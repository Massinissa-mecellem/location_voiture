import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import type { ContractListQuery, ContractWrite } from "./contract.schemas";
import { appendInclusiveDateRange } from "../../utils/date-range";
import { datePart } from "../../utils/date-time-local";

export interface TariffRecord {
  id: number;
  dailyRate: string | null;
  includedDays: number | null;
  caution: string | null;
  extraKmRate: string | null;
  stampAmount: string | null;
  vatRate: number | null;
  paymentMethod: string | null;
  status: string | null;
  catalogTotal: string | null;
}

export interface TariffSnapshot extends TariffRecord {}

export interface ContractRecord {
  id: number;
  contractNumber: string;
  createdAt: string;
  startDate: string;
  endDate: string;
  startDateTime: string;
  endDateTime: string;
  days: number;
  dailyRate: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  paymentStatus: "non_regle" | "partiellement_regle" | "regle";
  caution: string;
  departureMileage: string;
  allowedMileage: string;
  returnMileage: string | null;
  nextServiceMileage: string | null;
  extraKilometers: string | null;
  status: string;
  clientId: number;
  vehicleId: number;
  tariffId: number;
  reservationId: number | null;
  clientName: string;
  clientPhone: string | null;
  clientEmail: string | null;
  clientBirthDate: string | null;
  clientIdentityNumber: string | null;
  clientLicenseNumber: string | null;
  clientLicenseExpiry: string | null;
  clientAddress: string | null;
  clientCity: string | null;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  registration: string | null;
  vehicleColor: string | null;
  vehicleYear: number | null;
  vehiclePhoto: string | null;
  vehicleMileage: number | null;
  fuel: string | null;
  tariffSnapshot: TariffSnapshot;
}

export interface AvailableVehicleRecord {
  id: number;
  brand: string | null;
  model: string | null;
  registration: string | null;
  photoUrl: string | null;
  mileage: number | null;
  fuel: string | null;
  status: string;
  tariffId: number | null;
}

export interface ContractWriteValues extends ContractWrite {
  extraKilometers: number | null;
  totalAmount: number;
  tariffSnapshot: TariffSnapshot;
}

const tariffFields = `
  t.id_tarif AS id,
  t.tarif_par_jours::text AS "dailyRate",
  t.nombre_jours AS "includedDays",
  t.caution::text AS caution,
  t.suppliment::text AS "extraKmRate",
  t.timber::text AS "stampAmount",
  t.tva AS "vatRate",
  t.mode_paiement AS "paymentMethod",
  t.statut AS status,
  t.montant_total::text AS "catalogTotal"`;

const contractFields = `
  c.id_contrat AS id,
  'CON-' || lpad(c.id_contrat::text, 6, '0') AS "contractNumber",
  to_char(c.date_creation AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "createdAt",
  (c.date_heure_depart AT TIME ZONE 'Africa/Algiers')::date::text AS "startDate",
  (c.date_heure_retour AT TIME ZONE 'Africa/Algiers')::date::text AS "endDate",
  to_char(c.date_heure_depart AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "startDateTime",
  to_char(c.date_heure_retour AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "endDateTime",
  GREATEST(1, CEIL(EXTRACT(EPOCH FROM (c.date_heure_retour - c.date_heure_depart)) / 86400))::integer AS days,
  c.tarification_snapshot ->> 'dailyRate' AS "dailyRate",
  c.montant_total::text AS "totalAmount",
  c.tarification_snapshot ->> 'caution' AS caution,
  COALESCE(payments.paid_amount, 0)::text AS "paidAmount",
  GREATEST(c.montant_total - COALESCE(payments.paid_amount, 0), 0)::text AS "balanceDue",
  CASE
    WHEN COALESCE(payments.paid_amount, 0) <= 0 THEN 'non_regle'
    WHEN COALESCE(payments.paid_amount, 0) >= c.montant_total THEN 'regle'
    ELSE 'partiellement_regle'
  END AS "paymentStatus",
  c.km_depart::text AS "departureMileage",
  c.km_autorise::text AS "allowedMileage",
  c.km_retour::text AS "returnMileage",
  c.km_prochain::text AS "nextServiceMileage",
  c.km_plus::text AS "extraKilometers",
  c.statut AS status,
  c.client_id AS "clientId",
  c.vehicule_id AS "vehicleId",
  c.id_tarif AS "tariffId",
  c.reserv_id AS "reservationId",
  concat_ws(' ', cl.prenom_client, cl.nom_client) AS "clientName",
  cl.telephone AS "clientPhone",
  cl.email AS "clientEmail",
  cl.date_naissance::text AS "clientBirthDate",
  cl.numero_piece_identite AS "clientIdentityNumber",
  cl.numero_permis AS "clientLicenseNumber",
  cl.date_expiration_permis::text AS "clientLicenseExpiry",
  cl.address AS "clientAddress",
  cl.ville AS "clientCity",
  v.marque AS "vehicleBrand",
  v.model AS "vehicleModel",
  v.immatriculation AS registration,
  v.couleur AS "vehicleColor",
  v.annee AS "vehicleYear",
  v.photo AS "vehiclePhoto",
  v.kilometrage AS "vehicleMileage",
  v.energie AS fuel,
  c.tarification_snapshot AS "tariffSnapshot"`;

const contractJoins = `
  FROM public.contrats c
  JOIN public.client cl ON cl.client_id = c.client_id
  JOIN public.vehicules v ON v.vehicule_id = c.vehicule_id
  LEFT JOIN LATERAL (
    SELECT SUM(CASE WHEN p.sens = 'entree' THEN p.montant_v ELSE -p.montant_v END) AS paid_amount
    FROM public.versement p
    WHERE p.contrat_id = c.id_contrat
       OR (c.reserv_id IS NOT NULL AND p.reservation_id = c.reserv_id)
  ) payments ON true`;

export const contractRepository = {
  async list(query: ContractListQuery) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (query.q) {
      values.push(`%${query.q}%`);
      conditions.push(`(
        ('CON-' || lpad(c.id_contrat::text, 6, '0')) ILIKE $${values.length}
        OR cl.nom_client ILIKE $${values.length}
        OR cl.prenom_client ILIKE $${values.length}
        OR v.marque ILIKE $${values.length}
        OR v.model ILIKE $${values.length}
        OR v.immatriculation ILIKE $${values.length}
      )`);
    }
    appendInclusiveDateRange(conditions, values, "c.date_creation", {
      from: query.debut,
      to: query.fin,
    }, true);
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const countResult = await pool.query<{
      total: string;
      dateMin: string | null;
      dateMax: string | null;
    }>(
      `SELECT count(*)::text AS total,
              (SELECT MIN(date_creation AT TIME ZONE 'Africa/Algiers')::date::text FROM public.contrats) AS "dateMin",
              (SELECT MAX(date_creation AT TIME ZONE 'Africa/Algiers')::date::text FROM public.contrats) AS "dateMax"
       ${contractJoins} ${where}`,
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
      numero: "c.id_contrat",
      date_creation: "c.date_creation",
      date_depart: "c.date_heure_depart",
      montant_total: "c.montant_total",
    } as const;
    const result = await pool.query<ContractRecord>(
      `SELECT ${contractFields}
       ${contractJoins}
       ${where}
       ORDER BY ${sortColumns[query.sort]} ${query.order.toUpperCase()}, c.id_contrat DESC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return { rows: result.rows, total, meta };
  },

  async findById(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<ContractRecord>(
      `SELECT ${contractFields} ${contractJoins} WHERE c.id_contrat = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async findForUpdate(id: number, executor: PoolClient) {
    const result = await executor.query<{
      id: number;
      clientId: number;
      vehicleId: number;
      tariffId: number;
      reservationId: number | null;
      startDateTime: string;
      endDateTime: string;
      departureMileage: string;
      allowedMileage: string;
      returnMileage: string | null;
      nextServiceMileage: string | null;
      status: string;
      totalAmount: string;
      tariffSnapshot: TariffSnapshot;
    }>(
      `SELECT id_contrat AS id, client_id AS "clientId", vehicule_id AS "vehicleId",
              id_tarif AS "tariffId", reserv_id AS "reservationId",
              to_char(date_heure_depart AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "startDateTime",
              to_char(date_heure_retour AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "endDateTime",
              km_depart::text AS "departureMileage", km_autorise::text AS "allowedMileage",
              km_retour::text AS "returnMileage", km_prochain::text AS "nextServiceMileage",
              statut AS status, montant_total::text AS "totalAmount",
              tarification_snapshot AS "tariffSnapshot"
       FROM public.contrats WHERE id_contrat = $1 FOR UPDATE`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async findVehicleForUpdate(id: number, executor: PoolClient) {
    const result = await executor.query<{
      id: number;
      tariffId: number | null;
      mileage: number | null;
      status: string;
    }>(
      `SELECT vehicule_id AS id, tarif_id AS "tariffId", kilometrage AS mileage, statut AS status
       FROM public.vehicules WHERE vehicule_id = $1 FOR UPDATE`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async clientExists(id: number, executor: PoolClient) {
    const result = await executor.query("SELECT 1 FROM public.client WHERE client_id = $1", [id]);
    return result.rowCount === 1;
  },

  async findTariffForVehicle(vehicleId: number, tariffId: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<TariffRecord>(
      `SELECT ${tariffFields}
       FROM public.vehicules v
       JOIN public.tarifications t ON t.id_tarif = v.tarif_id
       WHERE v.vehicule_id = $1 AND t.id_tarif = $2`,
      [vehicleId, tariffId],
    );
    return result.rows[0] ?? null;
  },

  async tariffsForVehicle(vehicleId: number) {
    const result = await pool.query<TariffRecord>(
      `SELECT ${tariffFields}
       FROM public.vehicules v
       JOIN public.tarifications t ON t.id_tarif = v.tarif_id
       WHERE v.vehicule_id = $1
       ORDER BY t.id_tarif`,
      [vehicleId],
    );
    return result.rows;
  },

  async listAvailableVehicles(
    startDateTime: string,
    endDateTime: string,
    reservationId: number | null,
    contractId: number | null,
  ) {
    const result = await pool.query<AvailableVehicleRecord>(
      `SELECT v.vehicule_id AS id, v.marque AS brand, v.model,
              v.immatriculation AS registration, v.photo AS "photoUrl",
              v.kilometrage AS mileage, v.energie AS fuel, v.statut AS status,
              v.tarif_id AS "tariffId"
       FROM public.vehicules v
       WHERE v.statut NOT IN ('maintenance', 'hors_service')
         AND NOT EXISTS (
           SELECT 1 FROM public.reservations r
           WHERE r.vehicule_id = v.vehicule_id
             AND r.statut IN ('en_attente', 'confirmee', 'en_cours')
             AND r.date_heure_depart < ($2::timestamp AT TIME ZONE 'Africa/Algiers')
             AND r.date_heure_retour > ($1::timestamp AT TIME ZONE 'Africa/Algiers')
             AND ($3::integer IS NULL OR r.reserv_id <> $3)
         )
         AND NOT EXISTS (
           SELECT 1 FROM public.contrats c
           WHERE c.vehicule_id = v.vehicule_id
             AND c.statut = 'actif'
             AND c.date_heure_depart < ($2::timestamp AT TIME ZONE 'Africa/Algiers')
             AND c.date_heure_retour > ($1::timestamp AT TIME ZONE 'Africa/Algiers')
             AND ($4::integer IS NULL OR c.id_contrat <> $4)
         )
       ORDER BY v.marque ASC NULLS LAST, v.model ASC NULLS LAST, v.vehicule_id`,
      [startDateTime, endDateTime, reservationId, contractId],
    );
    return result.rows;
  },

  async findReservationForContract(id: number, executor: PoolClient) {
    const result = await executor.query<{
      id: number;
      clientId: number;
      vehicleId: number;
      startDateTime: string;
      endDateTime: string;
      status: string;
      dailyRate: string | null;
      caution: string;
    }>(
      `SELECT reserv_id AS id, client_id AS "clientId", vehicule_id AS "vehicleId",
              to_char(date_heure_depart AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "startDateTime",
              to_char(date_heure_retour AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD"T"HH24:MI') AS "endDateTime",
              statut AS status, tarif_par_jour::text AS "dailyRate", caution::text AS caution
       FROM public.reservations WHERE reserv_id = $1 FOR UPDATE`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async hasReservationOverlap(
    vehicleId: number,
    startDateTime: string,
    endDateTime: string,
    excludeReservationId: number | null,
    executor: PoolClient,
  ) {
    const result = await executor.query<{ id: number }>(
      `SELECT reserv_id AS id FROM public.reservations
       WHERE vehicule_id = $1
         AND statut IN ('en_attente', 'confirmee', 'en_cours')
         AND date_heure_depart < ($3::timestamp AT TIME ZONE 'Africa/Algiers')
         AND date_heure_retour > ($2::timestamp AT TIME ZONE 'Africa/Algiers')
         AND ($4::integer IS NULL OR reserv_id <> $4)
       LIMIT 1`,
      [vehicleId, startDateTime, endDateTime, excludeReservationId],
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
      `SELECT id_contrat AS id FROM public.contrats
       WHERE vehicule_id = $1
         AND statut = 'actif'
         AND date_heure_depart < ($3::timestamp AT TIME ZONE 'Africa/Algiers')
         AND date_heure_retour > ($2::timestamp AT TIME ZONE 'Africa/Algiers')
         AND ($4::integer IS NULL OR id_contrat <> $4)
       LIMIT 1`,
      [vehicleId, startDateTime, endDateTime, excludeContractId],
    );
    return result.rows[0] ?? null;
  },

  async reservationExistsWithContract(id: number, excludeContractId: number | null, executor: PoolClient) {
    const result = await executor.query(
      `SELECT 1 FROM public.contrats
       WHERE reserv_id = $1 AND ($2::integer IS NULL OR id_contrat <> $2)
       LIMIT 1`,
      [id, excludeContractId],
    );
    return result.rowCount === 1;
  },

  async create(values: ContractWriteValues, executor: PoolClient) {
    const result = await executor.query<{ id: number }>(
      `INSERT INTO public.contrats (
         date_depart, date_retour, km_depart, km_autorise, km_prochain, km_plus,
         km_retour, client_id, vehicule_id, id_tarif, reserv_id, date_creation,
         montant_total, tarification_snapshot, statut, date_heure_depart, date_heure_retour
       ) VALUES (
         $1::date, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), $12, $13::jsonb, $14,
         ($15::timestamp AT TIME ZONE 'Africa/Algiers'), ($16::timestamp AT TIME ZONE 'Africa/Algiers')
       )
       RETURNING id_contrat AS id`,
      [
        datePart(values.startDateTime),
        datePart(values.endDateTime),
        values.departureMileage,
        values.allowedMileage,
        values.nextServiceMileage ?? null,
        values.extraKilometers,
        values.returnMileage ?? null,
        values.clientId,
        values.vehicleId,
        values.tariffId,
        values.reservationId ?? null,
        values.totalAmount,
        JSON.stringify(values.tariffSnapshot),
        values.status,
        values.startDateTime,
        values.endDateTime,
      ],
    );
    return result.rows[0];
  },

  async update(id: number, values: ContractWriteValues, executor: PoolClient) {
    await executor.query(
      `UPDATE public.contrats
       SET date_depart = $1::date, date_retour = $2::date,
           date_heure_depart = ($15::timestamp AT TIME ZONE 'Africa/Algiers'),
           date_heure_retour = ($16::timestamp AT TIME ZONE 'Africa/Algiers'),
           km_depart = $3,
           km_autorise = $4, km_prochain = $5, km_plus = $6, km_retour = $7,
           client_id = $8, vehicule_id = $9, id_tarif = $10, reserv_id = $11,
           montant_total = $12, tarification_snapshot = $13::jsonb, statut = $14
       WHERE id_contrat = $17`,
      [
        datePart(values.startDateTime),
        datePart(values.endDateTime),
        values.departureMileage,
        values.allowedMileage,
        values.nextServiceMileage ?? null,
        values.extraKilometers,
        values.returnMileage ?? null,
        values.clientId,
        values.vehicleId,
        values.tariffId,
        values.reservationId ?? null,
        values.totalAmount,
        JSON.stringify(values.tariffSnapshot),
        values.status,
        values.startDateTime,
        values.endDateTime,
        id,
      ],
    );
  },

  async cancel(id: number, executor: PoolClient) {
    await executor.query(
      "UPDATE public.contrats SET statut = 'annule' WHERE id_contrat = $1",
      [id],
    );
  },

  async deleteDraft(id: number, executor: PoolClient) {
    await executor.query(
      "DELETE FROM public.contrats WHERE id_contrat = $1 AND statut = 'brouillon'",
      [id],
    );
  },
};
