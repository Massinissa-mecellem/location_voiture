import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import type {
  VehicleAvailabilityQuery,
  VehicleListQuery,
  VehicleUpdate,
  VehicleWrite,
} from "./vehicule.schemas";

export interface VehicleRecord {
  id: number;
  brand: string | null;
  model: string | null;
  serialNumber: number;
  horsepower: number;
  fuel: string | null;
  transmission: string | null;
  tariffId: number | null;
  photoUrl: string | null;
  registration: string | null;
  year: number | null;
  color: string | null;
  seats: number | null;
  mileage: number | null;
  dailyRate: string;
  status: string;
  hasReservations: boolean;
}

export const effectiveVehicleStatus = `CASE
  WHEN v.statut IN ('maintenance', 'hors_service') THEN v.statut
  WHEN EXISTS (
    SELECT 1
    FROM public.reservations active_reservation
    WHERE active_reservation.vehicule_id = v.vehicule_id
      AND active_reservation.statut = 'en_cours'
      AND active_reservation.date_heure_depart <= now()
  ) THEN 'loue'
  ELSE v.statut
END`;

export const vehicleFields = `
  v.vehicule_id AS id,
  v.marque AS brand,
  v.model,
  v.num_serie AS "serialNumber",
  v.puissance AS horsepower,
  v.energie AS fuel,
  v.type AS transmission,
  v.tarif_id AS "tariffId",
  v.photo AS "photoUrl",
  v.immatriculation AS registration,
  v.annee AS year,
  v.couleur AS color,
  v.nombre_places AS seats,
  v.kilometrage AS mileage,
  COALESCE((
    SELECT t.tarif_par_jours
    FROM public.tarifications t
    WHERE t.id_tarif = v.tarif_id
  ), 0)::text AS "dailyRate",
  ${effectiveVehicleStatus} AS status,
  EXISTS (
    SELECT 1
    FROM public.reservations any_reservation
    WHERE any_reservation.vehicule_id = v.vehicule_id
  ) AS "hasReservations"`;

const updateColumns: Record<Exclude<keyof VehicleUpdate, "dailyRate">, string> = {
  brand: "marque",
  model: "model",
  serialNumber: "num_serie",
  horsepower: "puissance",
  fuel: "energie",
  transmission: "type",
  registration: "immatriculation",
  year: "annee",
  color: "couleur",
  seats: "nombre_places",
  mileage: "kilometrage",
  status: "statut",
};

export const vehicleRepository = {
  async list(query: VehicleListQuery) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (query.q) {
      values.push(`%${query.q}%`);
      conditions.push(`(v.marque ILIKE $${values.length} OR v.model ILIKE $${values.length} OR v.immatriculation ILIKE $${values.length})`);
    }
    if (query.status) {
      values.push(query.status);
      conditions.push(`${effectiveVehicleStatus} = $${values.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const countResult = await pool.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM public.vehicules v ${where}`,
      values,
    );
    const total = Number(countResult.rows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.limit;
    const pageValues = [...values, query.limit, offset];
    const result = await pool.query<VehicleRecord>(
      `SELECT ${vehicleFields}
       FROM public.vehicules v
       ${where}
       ORDER BY v.marque ASC NULLS LAST, v.model ASC NULLS LAST, v.vehicule_id ASC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return { rows: result.rows, total };
  },

  async findById(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<VehicleRecord>(
      `SELECT ${vehicleFields} FROM public.vehicules v WHERE v.vehicule_id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async findAvailable(query: VehicleAvailabilityQuery) {
    const result = await pool.query<VehicleRecord>(
      `SELECT ${vehicleFields}
       FROM public.vehicules v
       WHERE v.statut NOT IN ('maintenance', 'hors_service')
         AND NOT EXISTS (
           SELECT 1
           FROM public.reservations r
           WHERE r.vehicule_id = v.vehicule_id
           AND r.statut IN ('en_attente', 'confirmee', 'en_cours')
             AND r.date_heure_depart < ($2::timestamp AT TIME ZONE 'Africa/Algiers')
             AND r.date_heure_retour > ($1::timestamp AT TIME ZONE 'Africa/Algiers')
             AND ($3::integer IS NULL OR r.reserv_id <> $3)
         )
       ORDER BY v.marque ASC NULLS LAST, v.model ASC NULLS LAST, v.vehicule_id ASC`,
      [query.debut, query.fin, query.excludeId ?? null],
    );
    return result.rows;
  },

  async createTariff(dailyRate: number, executor: PoolClient) {
    const result = await executor.query<{ id: number }>(
      `INSERT INTO public.tarifications (tarif_par_jours, caution, suppliment, timber, tva, statut)
       VALUES ($1, 0, 0, 0, 0, 'actif')
       RETURNING id_tarif AS id`,
      [dailyRate],
    );
    return result.rows[0]?.id ?? null;
  },

  async countVehiclesForTariff(tariffId: number, executor: PoolClient) {
    const result = await executor.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.vehicules WHERE tarif_id = $1",
      [tariffId],
    );
    return Number(result.rows[0]?.count ?? 0);
  },

  async updateTariffDailyRate(tariffId: number, dailyRate: number, executor: PoolClient) {
    const result = await executor.query(
      "UPDATE public.tarifications SET tarif_par_jours = $1 WHERE id_tarif = $2",
      [dailyRate, tariffId],
    );
    return result.rowCount === 1;
  },

  async cloneTariffWithDailyRate(tariffId: number, dailyRate: number, executor: PoolClient) {
    const result = await executor.query<{ id: number }>(
      `INSERT INTO public.tarifications (
         tarif_par_jours, nombre_jours, caution, suppliment, timber,
         mode_paiement, tva, statut, montant_total
       )
       SELECT $2, nombre_jours, caution, suppliment, timber,
              mode_paiement, tva, statut, montant_total
       FROM public.tarifications
       WHERE id_tarif = $1
       RETURNING id_tarif AS id`,
      [tariffId, dailyRate],
    );
    return result.rows[0]?.id ?? null;
  },

  async assignTariff(vehicleId: number, tariffId: number, executor: PoolClient) {
    await executor.query(
      "UPDATE public.vehicules SET tarif_id = $1 WHERE vehicule_id = $2",
      [tariffId, vehicleId],
    );
  },

  async create(input: VehicleWrite, tariffId: number, photoUrl: string | null, executor: PoolClient) {
    const result = await executor.query<VehicleRecord>(
      `INSERT INTO public.vehicules AS v (
         marque, model, num_serie, puissance, energie, type, tarif_id, photo,
         immatriculation, annee, couleur, nombre_places, kilometrage, statut
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING ${vehicleFields}`,
      [
        input.brand,
        input.model,
        input.serialNumber,
        input.horsepower,
        input.fuel ?? null,
        input.transmission ?? null,
        tariffId,
        photoUrl,
        input.registration,
        input.year ?? null,
        input.color ?? null,
        input.seats ?? null,
        input.mileage ?? null,
        input.status,
      ],
    );
    return result.rows[0];
  },

  async update(id: number, input: Omit<VehicleUpdate, "dailyRate">, photoUrl: string | undefined, executor: PoolClient) {
    const entries = Object.entries(input) as [Exclude<keyof VehicleUpdate, "dailyRate">, unknown][];
    const assignments = entries.map(([key], index) => `${updateColumns[key]} = $${index + 1}`);
    const values = entries.map(([, value]) => value ?? null);
    if (photoUrl !== undefined) {
      assignments.push(`photo = $${values.length + 1}`);
      values.push(photoUrl);
    }
    if (assignments.length === 0) return this.findById(id, executor);
    values.push(id);
    const result = await executor.query<VehicleRecord>(
      `UPDATE public.vehicules v
       SET ${assignments.join(", ")}
       WHERE v.vehicule_id = $${values.length}
       RETURNING ${vehicleFields}`,
      values,
    );
    return result.rows[0] ?? null;
  },

  async lock(id: number, executor: PoolClient) {
    await executor.query(
      "SELECT vehicule_id FROM public.vehicules WHERE vehicule_id = $1 FOR UPDATE",
      [id],
    );
  },

  async hasReservations(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<{ has_reservations: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM public.reservations WHERE vehicule_id = $1) AS has_reservations",
      [id],
    );
    return result.rows[0]?.has_reservations ?? false;
  },

  async delete(id: number, executor: PoolClient) {
    await executor.query("DELETE FROM public.vehicules WHERE vehicule_id = $1", [id]);
  },
};
