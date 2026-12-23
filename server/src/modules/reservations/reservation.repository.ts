import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import type { ReservationListQuery, ReservationWrite } from "./reservation.schemas";
import { appendInclusiveDateRange } from "../../utils/date-range";
import { datePart } from "../../utils/date-time-local";

export interface ReservationRecord {
  id: number;
  number: string;
  startDate: string;
  endDate: string;
  startDateTime: string;
  endDateTime: string;
  days: number;
  dailyRate: string | null;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  paymentStatus: "non_regle" | "partiellement_regle" | "regle";
  clientId: number;
  vehicleId: number;
  status: string;
  deposit: string;
  caution: string;
  notes: string | null;
  clientName: string;
  clientPhone: string | null;
  clientEmail: string | null;
  clientAddress: string | null;
  clientCity: string | null;
  clientBirthDate: string | null;
  clientIdentityNumber: string | null;
  clientLicenseNumber: string | null;
  clientLicenseExpiry: string | null;
  contractId: number | null;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  registration: string | null;
  vehicleColor: string | null;
  vehicleYear: number | null;
  mileage: number | null;
  fuel: string | null;
  transmission: string | null;
}

export const reservationFields = `
  r.reserv_id AS id,
  r.numero AS number,
  r.date_debut::text AS "startDate",
  r.date_fin::text AS "endDate",
  to_char(r.date_heure_depart AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "startDateTime",
  to_char(r.date_heure_retour AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "endDateTime",
  r.nombre_jours AS days,
  r.tarif_par_jour::text AS "dailyRate",
  r.montant_total::text AS "totalAmount",
  COALESCE(payments.paid_amount, 0)::text AS "paidAmount",
  GREATEST(COALESCE(r.montant_total, 0) - COALESCE(payments.paid_amount, 0), 0)::text AS "balanceDue",
  CASE
    WHEN COALESCE(payments.paid_amount, 0) <= 0 THEN 'non_regle'
    WHEN COALESCE(payments.paid_amount, 0) >= COALESCE(r.montant_total, 0) THEN 'regle'
    ELSE 'partiellement_regle'
  END AS "paymentStatus",
  r.client_id AS "clientId",
  r.vehicule_id AS "vehicleId",
  r.statut AS status,
  r.acompte::text AS deposit,
  r.caution::text AS caution,
  linked_contract.id_contrat AS "contractId",
  r.notes,
  concat_ws(' ', c.prenom_client, c.nom_client) AS "clientName",
  c.telephone AS "clientPhone",
  c.email AS "clientEmail",
  c.address AS "clientAddress",
  c.ville AS "clientCity",
  c.date_naissance::text AS "clientBirthDate",
  c.numero_piece_identite AS "clientIdentityNumber",
  c.numero_permis AS "clientLicenseNumber",
  c.date_expiration_permis::text AS "clientLicenseExpiry",
  v.marque AS "vehicleBrand",
  v.model AS "vehicleModel",
  v.immatriculation AS registration,
  v.couleur AS "vehicleColor",
  v.annee AS "vehicleYear",
  COALESCE(r.kilometrage_depart, v.kilometrage) AS mileage,
  COALESCE(r.carburant_depart, v.energie) AS fuel,
  v.type AS transmission`;

export const reservationJoins = `
  FROM public.reservations r
  JOIN public.client c ON c.client_id = r.client_id
  JOIN public.vehicules v ON v.vehicule_id = r.vehicule_id
  LEFT JOIN public.contrats linked_contract ON linked_contract.reserv_id = r.reserv_id
  LEFT JOIN LATERAL (
    SELECT SUM(CASE WHEN p.sens = 'entree' THEN p.montant_v ELSE -p.montant_v END) AS paid_amount
    FROM public.versement p
    WHERE p.reservation_id = r.reserv_id
       OR (linked_contract.id_contrat IS NOT NULL AND p.contrat_id = linked_contract.id_contrat)
  ) payments ON true`;

export const reservationRepository = {
  async list(query: ReservationListQuery) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (query.q) {
      values.push(`%${query.q}%`);
      conditions.push(`(
        r.numero ILIKE $${values.length}
        OR c.nom_client ILIKE $${values.length}
        OR c.prenom_client ILIKE $${values.length}
        OR v.marque ILIKE $${values.length}
        OR v.model ILIKE $${values.length}
        OR v.immatriculation ILIKE $${values.length}
      )`);
    }
    if (query.statut) {
      values.push(query.statut);
      conditions.push(`r.statut = $${values.length}`);
    }
    appendInclusiveDateRange(conditions, values, "r.date_debut", {
      from: query.debut,
      to: query.fin,
    });
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const countResult = await pool.query<{
      total: string;
      dateMin: string | null;
      dateMax: string | null;
    }>(
      `SELECT count(*)::text AS total,
              (SELECT MIN(date_debut)::text FROM public.reservations) AS "dateMin",
              (SELECT MAX(date_debut)::text FROM public.reservations) AS "dateMax"
       ${reservationJoins} ${where}`,
      values,
    );
    const total = Number(countResult.rows[0]?.total ?? 0);
    const meta = {
      dateMin: countResult.rows[0]?.dateMin ?? null,
      dateMax: countResult.rows[0]?.dateMax ?? null,
    };
    const offset = (query.page - 1) * query.limit;
    const pageValues = [...values, query.limit, offset];
    const sortColumns = {
      numero: "r.numero",
      date_debut: "r.date_debut",
      date_fin: "r.date_fin",
      montant_total: "r.montant_total",
    } as const;
    const result = await pool.query<ReservationRecord>(
      `SELECT ${reservationFields}
       ${reservationJoins}
       ${where}
       ORDER BY ${sortColumns[query.sort]} ${query.order.toUpperCase()}, r.reserv_id DESC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return { rows: result.rows, total, meta };
  },

  async findById(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<ReservationRecord>(
      `SELECT ${reservationFields} ${reservationJoins} WHERE r.reserv_id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async findForUpdate(id: number, executor: PoolClient) {
    const result = await executor.query<{
      id: number;
      contractId: number | null;
      clientId: number;
      vehicleId: number;
      startDateTime: string;
      endDateTime: string;
      dailyRate: string | null;
      status: string;
      deposit: string;
      caution: string;
      departureMileage: number | null;
      departureFuel: string | null;
      notes: string | null;
    }>(
      `SELECT reserv_id AS id, client_id AS "clientId", vehicule_id AS "vehicleId",
              to_char(date_heure_depart AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "startDateTime",
              to_char(date_heure_retour AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "endDateTime",
              tarif_par_jour::text AS "dailyRate", statut AS status,
              acompte::text AS deposit, caution::text AS caution,
              kilometrage_depart AS "departureMileage",
              carburant_depart AS "departureFuel", notes,
              (SELECT id_contrat FROM public.contrats WHERE reserv_id = $1) AS "contractId"
       FROM public.reservations
       WHERE reserv_id = $1
       FOR UPDATE`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async findVehicleForUpdate(id: number, executor: PoolClient) {
    const result = await executor.query<{
      id: number;
      dailyRate: string | null;
      status: string;
      mileage: number | null;
      fuel: string | null;
    }>(
      `SELECT v.vehicule_id AS id, t.tarif_par_jours::text AS "dailyRate", v.statut AS status,
              v.kilometrage AS mileage, v.energie AS fuel
       FROM public.vehicules v
       LEFT JOIN public.tarifications t ON t.id_tarif = v.tarif_id
       WHERE v.vehicule_id = $1
       FOR UPDATE OF v`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async lockVehicles(ids: number[], executor: PoolClient) {
    await executor.query(
      `SELECT vehicule_id
       FROM public.vehicules
       WHERE vehicule_id = ANY($1::integer[])
       ORDER BY vehicule_id
       FOR UPDATE`,
      [ids],
    );
  },

  async clientExists(id: number, executor: PoolClient) {
    const result = await executor.query("SELECT 1 FROM public.client WHERE client_id = $1", [id]);
    return result.rowCount === 1;
  },

  async hasOverlap(
    vehicleId: number,
    startDateTime: string,
    endDateTime: string,
    excludeId: number | null,
    executor: PoolClient,
  ) {
    const result = await executor.query<{ id: number }>(
      `SELECT reserv_id AS id
       FROM public.reservations
       WHERE vehicule_id = $1
         AND statut IN ('en_attente', 'confirmee', 'en_cours')
         AND date_heure_depart < ($3::timestamp AT TIME ZONE 'Africa/Algiers')
         AND date_heure_retour > ($2::timestamp AT TIME ZONE 'Africa/Algiers')
         AND ($4::integer IS NULL OR reserv_id <> $4)
       LIMIT 1`,
      [vehicleId, startDateTime, endDateTime, excludeId],
    );
    return result.rows[0] ?? null;
  },

  async hasContractOverlap(
    vehicleId: number,
    startDateTime: string,
    endDateTime: string,
    excludeContractId: number | null,
    executor: PoolClient,
  ) {
    const result = await executor.query<{ id: number }>(
      `SELECT id_contrat AS id
       FROM public.contrats
       WHERE vehicule_id = $1 AND statut = 'actif'
         AND date_heure_depart < ($3::timestamp AT TIME ZONE 'Africa/Algiers')
         AND date_heure_retour > ($2::timestamp AT TIME ZONE 'Africa/Algiers')
         AND ($4::integer IS NULL OR id_contrat <> $4)
       LIMIT 1`,
      [vehicleId, startDateTime, endDateTime, excludeContractId],
    );
    return result.rows[0] ?? null;
  },

  async create(
    input: ReservationWrite,
    values: {
      days: number;
      dailyRate: number;
      totalAmount: number;
    },
    executor: PoolClient,
  ) {
    const result = await executor.query<{ id: number; number: string }>(
      `WITH next_id AS (
         SELECT nextval('public.reservations_reserv_id_seq')::integer AS id
       )
       INSERT INTO public.reservations (
         reserv_id, numero, date_debut, date_fin, nombre_jours, tarif_par_jour,
         date_heure_depart, date_heure_retour,
         montant_total, client_id, vehicule_id, statut, acompte, caution,
         kilometrage_depart, carburant_depart, notes
       )
       SELECT id, 'RES-' || lpad(id::text, 6, '0'), $1::date, $2::date, $3, $4,
              ($1::timestamp AT TIME ZONE 'Africa/Algiers'), ($2::timestamp AT TIME ZONE 'Africa/Algiers'),
              $5, $6, $7, $8, $9, $10, $11, $12, $13
       FROM next_id
       RETURNING reserv_id AS id, numero AS number`,
      [
        datePart(input.startDateTime),
        datePart(input.endDateTime),
        values.days,
        values.dailyRate,
        values.totalAmount,
        input.clientId,
        input.vehicleId,
        input.status,
        input.deposit,
        input.caution,
        input.departureMileage ?? null,
        input.departureFuel ?? null,
        input.notes ?? null,
      ],
    );
    return result.rows[0];
  },

  async update(
    id: number,
    input: {
      clientId: number;
      vehicleId: number;
      startDateTime: string;
      endDateTime: string;
      days: number;
      dailyRate: number;
      totalAmount: number;
      status: string;
      deposit: number;
      caution: number;
      departureMileage: number | null;
      departureFuel: string | null;
      notes: string | null;
    },
    executor: PoolClient,
  ) {
    await executor.query(
      `UPDATE public.reservations
       SET client_id = $1, vehicule_id = $2, date_debut = $3::date, date_fin = $4::date,
           date_heure_depart = ($5::timestamp AT TIME ZONE 'Africa/Algiers'),
           date_heure_retour = ($6::timestamp AT TIME ZONE 'Africa/Algiers'),
           nombre_jours = $7, tarif_par_jour = $8, montant_total = $9, statut = $10,
           acompte = $11, caution = $12, kilometrage_depart = $13,
           carburant_depart = $14, notes = $15
       WHERE reserv_id = $16`,
      [
        input.clientId,
        input.vehicleId,
        datePart(input.startDateTime),
        datePart(input.endDateTime),
        input.startDateTime,
        input.endDateTime,
        input.days,
        input.dailyRate,
        input.totalAmount,
        input.status,
        input.deposit,
        input.caution,
        input.departureMileage,
        input.departureFuel,
        input.notes,
        id,
      ],
    );
  },

  async delete(id: number, executor: PoolClient) {
    await executor.query("DELETE FROM public.reservations WHERE reserv_id = $1", [id]);
  },
};
