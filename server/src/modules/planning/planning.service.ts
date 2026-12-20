import type { ReservationRecord } from "../reservations/reservation.repository";
import type { VehicleRecord } from "../vehicules/vehicule.repository";
import type { PlanningQuery } from "./planning.schemas";
import { planningRepository } from "./planning.repository";

export interface PlanningVehicle extends VehicleRecord {
  reservations: ReservationRecord[];
}

export const planningService = {
  async get(query: PlanningQuery) {
    const [vehicles, reservations] = await Promise.all([
      planningRepository.listVehicles(),
      planningRepository.listReservations(query),
    ]);
    const reservationsByVehicle = new Map<number, ReservationRecord[]>();
    for (const reservation of reservations) {
      const current = reservationsByVehicle.get(reservation.vehicleId) ?? [];
      current.push(reservation);
      reservationsByVehicle.set(reservation.vehicleId, current);
    }

    return {
      data: vehicles.map((vehicle): PlanningVehicle => ({
        ...vehicle,
        reservations: reservationsByVehicle.get(vehicle.id) ?? [],
      })),
    };
  },
};
