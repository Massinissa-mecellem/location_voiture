import { createHmac, randomBytes, randomUUID, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import { env } from "../../config/env";
import { AppError } from "../../errors/app-error";
import { recordActivity, type ActivityContext, type ActivityActor } from "../journal/activity.service";
import type { UserCreateInput } from "./auth.schemas";

const SESSION_COOKIE = "fm_care_session";
const SESSION_DURATION_SECONDS = 8 * 60 * 60;

interface UserRow {
  user_id: number;
  nom: string;
  email: string;
  role: "administrateur" | "gestionnaire";
  actif: boolean;
}

function scrypt(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(password, salt, 64, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey as Buffer);
    });
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${(await scrypt(password, salt)).toString("hex")}`;
}

async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const [algorithm, salt, expectedHex] = encoded.split("$");
  if (algorithm !== "scrypt" || !salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = await scrypt(password, salt);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

interface SessionClaims {
  userId: number;
  sessionId: string;
  expiresAt: number;
}

function createToken(userId: number, sessionId: string, expiresAt: number): string {
  const payload = Buffer.from(JSON.stringify({
    userId,
    sessionId,
    expiresAt,
  })).toString("base64url");
  const signature = createHmac("sha256", env.AUTH_SECRET).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function tokenClaims(token: string | undefined): SessionClaims | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", env.AUTH_SECRET).update(payload).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      userId?: unknown;
      sessionId?: unknown;
      expiresAt?: unknown;
    };
    if (
      typeof value.userId !== "number" || !Number.isInteger(value.userId)
      || typeof value.sessionId !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.sessionId)
      || typeof value.expiresAt !== "number" || value.expiresAt <= Math.floor(Date.now() / 1000)
    ) return null;
    return { userId: value.userId, sessionId: value.sessionId, expiresAt: value.expiresAt };
  } catch {
    return null;
  }
}

async function createSessionToken(userId: number, connection: PoolClient): Promise<string> {
  const sessionId = randomUUID();
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS;
  await connection.query(
    `DELETE FROM public.auth_sessions
     WHERE expires_at <= CURRENT_TIMESTAMP
        OR revoked_at < CURRENT_TIMESTAMP - INTERVAL '30 days'`,
  );
  await connection.query(
    `INSERT INTO public.auth_sessions (session_id, user_id, expires_at)
     VALUES ($1, $2, to_timestamp($3))`,
    [sessionId, userId, expiresAt],
  );
  return createToken(userId, sessionId, expiresAt);
}

function toActor(user: UserRow): ActivityActor {
  return { id: user.user_id, name: user.nom, role: user.role };
}

async function recordAuthentication(
  user: UserRow,
  action: "connexion" | "deconnexion",
  ipAddress?: string | null,
  connection?: PoolClient,
) {
  if (connection) {
    await recordActivity(connection, { actor: toActor(user), ipAddress }, {
      action,
      module: "authentification",
      entityId: user.user_id,
      entityLabel: `Utilisateur ${user.nom}`,
    });
    return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await recordActivity(client, { actor: toActor(user), ipAddress }, {
      action,
      module: "authentification",
      entityId: user.user_id,
      entityLabel: `Utilisateur ${user.nom}`,
    });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export const authService = {
  cookieName: SESSION_COOKIE,
  cookieMaxAge: SESSION_DURATION_SECONDS * 1000,

  async bootstrapStatus() {
    const result = await pool.query<{ has_users: boolean }>(
      "SELECT EXISTS(SELECT 1 FROM public.utilisateurs) AS has_users",
    );
    return { initialSetupRequired: !result.rows[0]?.has_users };
  },

  async bootstrap(input: { name: string; email: string; password: string }, ipAddress?: string | null) {
    const passwordHash = await hashPassword(input.password);
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      await connection.query("SELECT pg_advisory_xact_lock(91720341)");
      const current = await connection.query("SELECT 1 FROM public.utilisateurs LIMIT 1");
      if (current.rowCount) {
        throw new AppError(409, "INITIAL_SETUP_COMPLETE", "Le compte administrateur initial a déjà été créé.");
      }
      const created = await connection.query<UserRow>(
        `INSERT INTO public.utilisateurs (nom, email, mot_de_passe_hash, role)
         VALUES ($1, lower($2), $3, 'administrateur')
         RETURNING user_id, nom, email, role, actif`,
        [input.name, input.email, passwordHash],
      );
      const user = created.rows[0];
      if (!user) throw new AppError(500, "ADMIN_CREATE_FAILED", "Le compte administrateur n’a pas pu être créé.");
      await recordActivity(connection, { actor: toActor(user), ipAddress }, {
        action: "creation",
        module: "authentification",
        entityId: user.user_id,
        entityLabel: `Utilisateur ${user.nom}`,
      });
      const token = await createSessionToken(user.user_id, connection);
      await connection.query("COMMIT");
      return { user: toActor(user), token };
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async login(input: { email: string; password: string }, ipAddress?: string | null) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const result = await connection.query<UserRow & { mot_de_passe_hash: string }>(
        `SELECT user_id, nom, email, role, actif, mot_de_passe_hash
         FROM public.utilisateurs WHERE email = lower($1)`,
        [input.email],
      );
      const user = result.rows[0];
      if (!user?.actif || !await verifyPassword(input.password, user.mot_de_passe_hash)) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Adresse courriel ou mot de passe invalide.");
      }
      await recordAuthentication(user, "connexion", ipAddress, connection);
      const token = await createSessionToken(user.user_id, connection);
      await connection.query("COMMIT");
      return { user: toActor(user), token };
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async createUser(input: UserCreateInput, context: ActivityContext) {
    const passwordHash = await hashPassword(input.password);
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const result = await connection.query<UserRow>(
        `INSERT INTO public.utilisateurs (nom, email, mot_de_passe_hash, role)
         VALUES ($1, lower($2), $3, $4)
         RETURNING user_id, nom, email, role, actif`,
        [input.name, input.email, passwordHash, input.role],
      );
      const user = result.rows[0];
      if (!user) throw new AppError(500, "USER_CREATE_FAILED", "L’utilisateur n’a pas pu être créé.");
      await recordActivity(connection, context, {
        action: "creation",
        module: "authentification",
        entityId: user.user_id,
        entityLabel: `Utilisateur ${user.nom}`,
      });
      await connection.query("COMMIT");
      return toActor(user);
    } catch (error) {
      await connection.query("ROLLBACK");
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        throw new AppError(409, "USER_EMAIL_EXISTS", "Cette adresse courriel est déjà utilisée.");
      }
      throw error;
    } finally {
      connection.release();
    }
  },

  async currentOrNull(token: string | undefined) {
    const claims = tokenClaims(token);
    if (!claims) return null;
    const result = await pool.query<UserRow>(
      `SELECT u.user_id, u.nom, u.email, u.role, u.actif
       FROM public.auth_sessions s
       JOIN public.utilisateurs u ON u.user_id = s.user_id
       WHERE s.session_id = $1 AND s.user_id = $2
         AND s.revoked_at IS NULL
         AND s.expires_at > CURRENT_TIMESTAMP
         AND u.actif = TRUE`,
      [claims.sessionId, claims.userId],
    );
    const user = result.rows[0];
    return user ? toActor(user) : null;
  },

  async requireUser(token: string | undefined) {
    const user = await this.currentOrNull(token);
    if (!user) throw new AppError(401, "AUTHENTICATION_REQUIRED", "Connectez-vous pour accéder à cette page.");
    return user;
  },

  async logout(context: ActivityContext | undefined, token: string | undefined) {
    const claims = tokenClaims(token);
    if (!claims) return;

    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const activeSession = await connection.query(
        `SELECT session_id
         FROM public.auth_sessions
         WHERE session_id = $1 AND user_id = $2 AND revoked_at IS NULL
         FOR UPDATE`,
        [claims.sessionId, claims.userId],
      );
      if (activeSession.rowCount && context) {
        await recordActivity(connection, context, {
          action: "deconnexion",
          module: "authentification",
          entityId: context.actor.id,
          entityLabel: `Utilisateur ${context.actor.name}`,
        });
      }
      if (activeSession.rowCount) {
        await connection.query(
          `UPDATE public.auth_sessions
           SET revoked_at = CURRENT_TIMESTAMP
           WHERE session_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
          [claims.sessionId, claims.userId],
        );
      }
      await connection.query("COMMIT");
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },
};
