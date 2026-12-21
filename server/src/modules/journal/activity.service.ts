import type { PoolClient } from "pg";
import type { Request } from "express";
import { AppError } from "../../errors/app-error";

export type ActivityAction =
  | "creation"
  | "modification"
  | "suppression"
  | "connexion"
  | "deconnexion"
  | "impression"
  | "export";

export interface ActivityActor {
  id: number | null;
  name: string;
  role?: "administrateur" | "gestionnaire";
}

export interface ActivityContext {
  actor: ActivityActor;
  ipAddress?: string | null;
}

export interface ActivityEntry {
  action: ActivityAction;
  module: string;
  entityId?: string | number | null;
  entityLabel: string;
  details?: Record<string, unknown>;
}

export function activityContext(request: Request): ActivityContext {
  if (!request.authUser) {
    throw new AppError(401, "AUTHENTICATION_REQUIRED", "Connectez-vous pour effectuer cette action.");
  }
  return { actor: request.authUser, ipAddress: request.ip };
}

const privateField = /password|mot_de_passe|token|identity|identite|permis|license|piece/i;

function safeDetails(details: Record<string, unknown> = {}) {
  return Object.fromEntries(
    Object.entries(details).filter(([key]) => !privateField.test(key)),
  );
}

export async function recordActivity(
  connection: PoolClient,
  context: ActivityContext,
  entry: ActivityEntry,
): Promise<number | null> {
  const result = await connection.query<{ id: number }>(
    `INSERT INTO public.journal_activite
       (user_id, user_nom, action, module, entite_id, entite_libelle, details, adresse_ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
     RETURNING id`,
    [
      context.actor.id,
      context.actor.name,
      entry.action,
      entry.module,
      entry.entityId == null ? null : String(entry.entityId),
      entry.entityLabel,
      JSON.stringify(safeDetails(entry.details)),
      context.ipAddress ?? null,
    ],
  );
  return result.rows[0]?.id ?? null;
}

export function changedFields<Previous extends object, Next extends object>(
  previous: Previous,
  next: Next,
  fields: string[],
): Record<string, { before: unknown; after: unknown }> {
  return Object.fromEntries(fields.flatMap((field) => {
    if (privateField.test(field)) return [];
    const before = Reflect.get(previous, field) ?? null;
    const after = Reflect.get(next, field) ?? null;
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    return [[field, { before, after }]];
  }));
}
