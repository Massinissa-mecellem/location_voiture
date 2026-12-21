import type { PoolClient } from "pg";
import { pool } from "../../config/database";

export interface AgencyRecord {
  id: number;
  name: string;
  address: string | null;
  location: string | null;
  phone: string | null;
  email: string | null;
  nif: string | null;
  nis: string | null;
  articleNumber: string | null;
  registerNumber: string | null;
  nin: string | null;
  updatedAt: string;
}

export interface AgencyWrite {
  name: string;
  address: string | null;
  location: string | null;
  phone: string | null;
  email: string | null;
  nif: string | null;
  nis: string | null;
  articleNumber: string | null;
  registerNumber: string | null;
  nin: string | null;
}

const fields = `
  id_agence AS id,
  nom_agence AS name,
  adresse AS address,
  localisation AS location,
  telephone AS phone,
  email,
  nif,
  nis,
  numero_article AS "articleNumber",
  numero_registre AS "registerNumber",
  nin,
  updated_at AS "updatedAt"`;

export const agenceRepository = {
  async find(executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<AgencyRecord>(
      `SELECT ${fields} FROM public.agence WHERE id_agence = 1`,
    );
    return result.rows[0] ?? null;
  },

  async save(input: AgencyWrite, executor: PoolClient) {
    const result = await executor.query<AgencyRecord>(
      `INSERT INTO public.agence (
         id_agence, nom_agence, adresse, localisation, telephone, email,
         nif, nis, numero_article, numero_registre, nin, updated_at
       ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
       ON CONFLICT (id_agence) DO UPDATE SET
         nom_agence = EXCLUDED.nom_agence,
         adresse = EXCLUDED.adresse,
         localisation = EXCLUDED.localisation,
         telephone = EXCLUDED.telephone,
         email = EXCLUDED.email,
         nif = EXCLUDED.nif,
         nis = EXCLUDED.nis,
         numero_article = EXCLUDED.numero_article,
         numero_registre = EXCLUDED.numero_registre,
         nin = EXCLUDED.nin,
         updated_at = now()
       RETURNING ${fields}`,
      [
        input.name,
        input.address,
        input.location,
        input.phone,
        input.email,
        input.nif,
        input.nis,
        input.articleNumber,
        input.registerNumber,
        input.nin,
      ],
    );
    return result.rows[0] ?? null;
  },
};
