import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import type { ClientListQuery, ClientUpdate, ClientWrite } from "./client.schemas";

export interface ClientRecord {
  id: number;
  firstName: string | null;
  lastName: string;
  birthDate: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  identityDocumentNumber: string | null;
  drivingLicenseNumber: string | null;
  drivingLicenseExpiry: string | null;
}

const clientFields = `
  client_id AS id,
  prenom_client AS "firstName",
  nom_client AS "lastName",
  date_naissance AS "birthDate",
  telephone AS phone,
  email,
  address,
  ville AS city,
  numero_piece_identite AS "identityDocumentNumber",
  numero_permis AS "drivingLicenseNumber",
  date_expiration_permis AS "drivingLicenseExpiry"`;

const updateColumns: Record<keyof ClientUpdate, string> = {
  firstName: "prenom_client",
  lastName: "nom_client",
  birthDate: "date_naissance",
  phone: "telephone",
  email: "email",
  address: "address",
  city: "ville",
  identityDocumentNumber: "numero_piece_identite",
  drivingLicenseNumber: "numero_permis",
  drivingLicenseExpiry: "date_expiration_permis",
};

function valuesFor(input: ClientWrite | ClientUpdate): unknown[] {
  return Object.entries(input).map(([, value]) => value ?? null);
}

export const clientRepository = {
  async list(query: ClientListQuery, executor: PoolClient | typeof pool = pool) {
    const search = query.q ? `%${query.q}%` : null;
    const where = search
      ? `WHERE c.nom_client ILIKE $1 OR c.prenom_client ILIKE $1 OR c.telephone ILIKE $1 OR c.email ILIKE $1`
      : "";
    const countResult = await executor.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM public.client c ${where}`,
      search ? [search] : [],
    );
    const total = Number(countResult.rows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.limit;
    const rowsResult = await executor.query<ClientRecord>(
      `SELECT ${clientFields}
       FROM public.client c
       ${where}
       ORDER BY c.nom_client ASC, c.client_id ASC
       LIMIT $${search ? 2 : 1} OFFSET $${search ? 3 : 2}`,
      search ? [search, query.limit, offset] : [query.limit, offset],
    );
    return { rows: rowsResult.rows, total };
  },

  async findById(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<ClientRecord>(
      `SELECT ${clientFields} FROM public.client c WHERE c.client_id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async create(input: ClientWrite, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<ClientRecord>(
      `INSERT INTO public.client (
         prenom_client, nom_client, date_naissance, telephone, email, address, ville,
         numero_piece_identite, numero_permis, date_expiration_permis
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING ${clientFields}`,
      [
        input.firstName,
        input.lastName,
        input.birthDate ?? null,
        input.phone,
        input.email ?? null,
        input.address ?? null,
        input.city ?? null,
        input.identityDocumentNumber ?? null,
        input.drivingLicenseNumber ?? null,
        input.drivingLicenseExpiry ?? null,
      ],
    );
    return result.rows[0];
  },

  async update(id: number, input: ClientUpdate, executor: PoolClient | typeof pool = pool) {
    const entries = Object.entries(input) as [keyof ClientUpdate, unknown][];
    const assignments = entries.map(([key], index) => `${updateColumns[key]} = $${index + 1}`);
    const values = valuesFor(input);
    values.push(id);
    const result = await executor.query<ClientRecord>(
      `UPDATE public.client c
       SET ${assignments.join(", ")}
       WHERE c.client_id = $${values.length}
       RETURNING ${clientFields}`,
      values,
    );
    return result.rows[0] ?? null;
  },

  async countActiveReservations(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<{ total: string }>(
      `SELECT count(*)::text AS total
       FROM public.reservations
       WHERE client_id = $1 AND statut IN ('en_attente', 'confirmee', 'en_cours')`,
      [id],
    );
    return Number(result.rows[0]?.total ?? 0);
  },

  async countReservations(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<{ total: string }>(
      "SELECT count(*)::text AS total FROM public.reservations WHERE client_id = $1",
      [id],
    );
    return Number(result.rows[0]?.total ?? 0);
  },

  async delete(id: number, executor: PoolClient | typeof pool = pool) {
    await executor.query("DELETE FROM public.client WHERE client_id = $1", [id]);
  },
};
