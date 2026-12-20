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
       WHERE r.date_debut <= $2::date
         AND r.date_fin > $1::date
       ORDER BY r.date_debut ASC, r.reserv_id ASC`,
      [query.from, query.to],
    );
    return result.rows;
  },
};
