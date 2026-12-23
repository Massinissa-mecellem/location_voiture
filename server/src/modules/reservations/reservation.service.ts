import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import { AppError } from "../../errors/app-error";
import { pageResult } from "../../utils/pagination";
import type { ReservationListQuery, ReservationUpdate, ReservationWrite } from "./reservation.schemas";
import { reservationRepository } from "./reservation.repository";
import { tresorerieService } from "../tresorerie/tresorerie.service";
import { changedFields, recordActivity, type ActivityContext } from "../journal/activity.service";
import { rentalDays } from "../../utils/date-time-local";

function amountFor(days: number, dailyRate: number): number {
  return Math.round(days * dailyRate * 100) / 100;
}

function todayInAlgeria(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

async function validateReferences(
  clientId: number,
  vehicleId: number,
  executor: PoolClient,
  reservationStatus: string,
) {
  if (!(await reservationRepository.clientExists(clientId, executor))) {
    throw new AppError(404, "CLIENT_NOT_FOUND", "Le client sélectionné est introuvable.");
  }
  const vehicle = await reservationRepository.findVehicleForUpdate(vehicleId, executor);
  if (!vehicle) throw new AppError(404, "VEHICLE_NOT_FOUND", "Le véhicule sélectionné est introuvable.");
  if (reservationStatus !== "annulee" && ["maintenance", "hors_service"].includes(vehicle.status)) {
    throw new AppError(409, "VEHICLE_UNAVAILABLE", "Ce véhicule est actuellement indisponible.");
  }
  if (vehicle.dailyRate === null) {
    throw new AppError(409, "VEHICLE_TARIFF_MISSING", "Aucune tarification journalière n’est liée à ce véhicule.");
  }
  return vehicle;
}

export const reservationService = {
  async list(query: ReservationListQuery) {
    const result = await reservationRepository.list(query);
    return {
      data: result.rows,
      pagination: pageResult(query.page, query.limit, result.total),
      meta: result.meta,
    };
  },

  async get(id: number) {
    const reservation = await reservationRepository.findById(id);
    if (!reservation) {
      throw new AppError(404, "RESERVATION_NOT_FOUND", "Cette réservation est introuvable.");
    }
    return reservation;
  },

  async logContractPdf(id: number, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const reservation = await reservationRepository.findById(id, connection);
      if (!reservation) throw new AppError(404, "RESERVATION_NOT_FOUND", "Cette réservation est introuvable.");
      await recordActivity(connection, context, {
        action: "impression",
        module: "contrats",
        entityId: id,
        entityLabel: `CON-${reservation.number} - ${reservation.vehicleBrand ?? ""} ${reservation.vehicleModel ?? ""}`.trim(),
      });
      await connection.query("COMMIT");
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async create(input: ReservationWrite, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const vehicle = await validateReferences(
        input.clientId,
        input.vehicleId,
        connection,
        input.status,
      );

      if (input.status !== "annulee") {
        const conflict = await reservationRepository.hasOverlap(
          input.vehicleId,
          input.startDateTime,
          input.endDateTime,
          null,
          connection,
        );
        if (conflict) {
          throw new AppError(
            409,
            "RESERVATION_OVERLAP",
            "Ce véhicule est déjà réservé sur tout ou partie de cette période.",
          );
        }
        const contractConflict = await reservationRepository.hasContractOverlap(
          input.vehicleId,
          input.startDateTime,
          input.endDateTime,
          null,
          connection,
        );
        if (contractConflict) {
          throw new AppError(409, "CONTRACT_OVERLAP", "Ce véhicule est déjà couvert par un contrat actif sur cette période.");
        }
      }

      const days = rentalDays(input.startDateTime, input.endDateTime);
      const dailyRate = Number(vehicle.dailyRate);
      if (!Number.isFinite(dailyRate) || dailyRate < 0) {
        throw new AppError(409, "INVALID_VEHICLE_RATE", "Le tarif journalier du véhicule est invalide.");
      }
      const totalAmount = amountFor(days, dailyRate);
      if (input.caution > totalAmount) {
        throw new AppError(400, "CAUTION_EXCEEDS_TOTAL", "L’avance (caution) ne peut pas dépasser le montant total.");
      }
      const created = await reservationRepository.create(
        {
          ...input,
          departureMileage:
            input.departureMileage === undefined ? vehicle.mileage : input.departureMileage,
          departureFuel: input.departureFuel === undefined ? vehicle.fuel : input.departureFuel,
        },
        { days, dailyRate, totalAmount },
        connection,
      );
      if (!created) {
        throw new AppError(500, "RESERVATION_CREATE_FAILED", "La réservation n’a pas pu être créée.");
      }
      await tresorerieService.recordReservationPayments({
        clientId: input.clientId,
        reservationId: created.id,
        deposit: input.deposit,
        caution: input.caution,
        accountId: input.accountId,
        date: todayInAlgeria(),
      }, connection, context);
      const reservation = await reservationRepository.findById(created.id, connection);
      await recordActivity(connection, context, {
        action: "creation",
        module: "reservations",
        entityId: created.id,
        entityLabel: `Réservation ${reservation?.number ?? created.id} - ${reservation?.vehicleBrand ?? ""} ${reservation?.vehicleModel ?? ""}`.trim(),
        details: { status: input.status },
      });
      await connection.query("COMMIT");
      return this.get(created.id);
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async update(id: number, changes: ReservationUpdate, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const existing = await reservationRepository.findForUpdate(id, connection);
      if (!existing) {
        throw new AppError(404, "RESERVATION_NOT_FOUND", "Cette réservation est introuvable.");
      }

      const input = {
        clientId: changes.clientId ?? existing.clientId,
        vehicleId: changes.vehicleId ?? existing.vehicleId,
        startDateTime: changes.startDateTime ?? existing.startDateTime,
        endDateTime: changes.endDateTime ?? existing.endDateTime,
        status: changes.status ?? existing.status,
        deposit: changes.deposit ?? Number(existing.deposit),
        caution: changes.caution ?? Number(existing.caution),
        departureMileage:
          changes.departureMileage === undefined ? existing.departureMileage : changes.departureMileage,
        departureFuel: changes.departureFuel === undefined ? existing.departureFuel : changes.departureFuel,
        notes: changes.notes === undefined ? existing.notes : changes.notes,
      };

      if (existing.contractId && (
        input.clientId !== existing.clientId
        || input.vehicleId !== existing.vehicleId
        || input.startDateTime !== existing.startDateTime
        || input.endDateTime !== existing.endDateTime
      )) {
        throw new AppError(409, "RESERVATION_LINKED_TO_CONTRACT", "Cette réservation est liée à un contrat. Modifiez d’abord le contrat ou annulez-le.");
      }

      if (input.endDateTime <= input.startDateTime) {
        throw new AppError(
          400,
          "INVALID_RESERVATION_DATES",
          "La date de fin doit être postérieure à la date de début.",
        );
      }

      await reservationRepository.lockVehicles(
        [...new Set([existing.vehicleId, input.vehicleId])].sort((a, b) => a - b),
        connection,
      );
      if (!(await reservationRepository.clientExists(input.clientId, connection))) {
        throw new AppError(404, "CLIENT_NOT_FOUND", "Le client sélectionné est introuvable.");
      }
      const vehicle = await reservationRepository.findVehicleForUpdate(input.vehicleId, connection);
      if (!vehicle) throw new AppError(404, "VEHICLE_NOT_FOUND", "Le véhicule sélectionné est introuvable.");
      if (input.status !== "annulee" && ["maintenance", "hors_service"].includes(vehicle.status)) {
        throw new AppError(409, "VEHICLE_UNAVAILABLE", "Ce véhicule est actuellement indisponible.");
      }
      if (input.vehicleId !== existing.vehicleId && vehicle.dailyRate === null) {
        throw new AppError(409, "VEHICLE_TARIFF_MISSING", "Aucune tarification journalière n’est liée au véhicule sélectionné.");
      }

      if (input.status !== "annulee") {
        const conflict = await reservationRepository.hasOverlap(
          input.vehicleId,
          input.startDateTime,
          input.endDateTime,
          id,
          connection,
        );
        if (conflict) {
          throw new AppError(
            409,
            "RESERVATION_OVERLAP",
            "Ce véhicule est déjà réservé sur tout ou partie de cette période.",
          );
        }
        const contractConflict = await reservationRepository.hasContractOverlap(
          input.vehicleId,
          input.startDateTime,
          input.endDateTime,
          existing.contractId,
          connection,
        );
        if (contractConflict) {
          throw new AppError(409, "CONTRACT_OVERLAP", "Ce véhicule est déjà couvert par un contrat actif sur cette période.");
        }
      }

      const days = rentalDays(input.startDateTime, input.endDateTime);
      const dailyRate = input.vehicleId === existing.vehicleId && existing.dailyRate !== null
        ? Number(existing.dailyRate)
        : Number(vehicle.dailyRate);
      if (!Number.isFinite(dailyRate) || dailyRate < 0) {
        throw new AppError(400, "INVALID_DAILY_RATE", "Le tarif journalier doit être un nombre positif.");
      }
      const totalAmount = amountFor(days, dailyRate);
      if (input.caution > totalAmount) {
        throw new AppError(400, "CAUTION_EXCEEDS_TOTAL", "L’avance (caution) ne peut pas dépasser le montant total.");
      }
      await reservationRepository.update(
        id,
        {
          ...input,
          days,
          dailyRate,
          totalAmount,
          departureMileage: input.departureMileage,
          departureFuel: input.departureFuel,
        },
        connection,
      );
      await tresorerieService.adjustReservationPayments({
        clientId: input.clientId,
        reservationId: id,
        previousDeposit: Number(existing.deposit),
        newDeposit: input.deposit,
        previousCaution: Number(existing.caution),
        newCaution: input.caution,
        accountId: changes.accountId,
        date: todayInAlgeria(),
      }, connection, context);
      const updated = await reservationRepository.findById(id, connection);
      await recordActivity(connection, context, {
        action: "modification",
        module: "reservations",
        entityId: id,
        entityLabel: `Réservation ${updated?.number ?? id} - ${updated?.vehicleBrand ?? ""} ${updated?.vehicleModel ?? ""}`.trim(),
        details: changedFields(
          {
            startDateTime: existing.startDateTime,
            endDateTime: existing.endDateTime,
            status: existing.status,
            dailyRate: existing.dailyRate,
            caution: existing.caution,
            deposit: existing.deposit,
          },
          {
            startDateTime: input.startDateTime,
            endDateTime: input.endDateTime,
            status: input.status,
            dailyRate,
            caution: input.caution,
            deposit: input.deposit,
          },
          ["startDateTime", "endDateTime", "status", "dailyRate", "caution", "deposit"],
        ),
      });
      await connection.query("COMMIT");
      return this.get(id);
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async delete(id: number, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const existing = await reservationRepository.findForUpdate(id, connection);
      if (!existing) {
        throw new AppError(404, "RESERVATION_NOT_FOUND", "Cette réservation est introuvable.");
      }
      await reservationRepository.lockVehicles([existing.vehicleId], connection);
      const reservation = await reservationRepository.findById(id, connection);
      await reservationRepository.delete(id, connection);
      await recordActivity(connection, context, {
        action: "suppression",
        module: "reservations",
        entityId: id,
        entityLabel: `Réservation ${reservation?.number ?? id} - ${reservation?.vehicleBrand ?? ""} ${reservation?.vehicleModel ?? ""}`.trim(),
      });
      await connection.query("COMMIT");
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },
};
