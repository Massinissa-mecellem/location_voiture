import { pool } from "../../config/database";
import { reservationJoins, reservationFields, type ReservationRecord } from "../reservations/reservation.repository";
import { vehicleFields, type VehicleRecord } from "../vehicules/vehicule.repository";
import type { PlanningQuery } from "./planning.schemas";

export const planningRepository = {
  async listVehicles() {
    const result = await pool.query<VehicleRecord>(
      `SELECT ${vehicleFields}
       FROM public.vehicules v
       ORDER BY v.marque ASC NULLS LAST, v.model ASC NULLS LAST, v.vehicule_id ASC`,
    );
    return result.rows;
  },

  async listReservations(query: PlanningQuery) {
    const result = await pool.query<ReservationRecord>(
      `SELECT ${reservationFields}
       ${reservationJoins}
       WHERE r.date_heure_depart < (($2::date + 1)::timestamp AT TIME ZONE 'Africa/Algiers')
         AND r.date_heure_retour > ($1::timestamp AT TIME ZONE 'Africa/Algiers')
       ORDER BY r.date_heure_depart ASC, r.reserv_id ASC`,
      [query.from, query.to],
    );
    return result.rows;
  },
};
