import { AppError } from "../../errors/app-error";
import { pool } from "../../config/database";
import { changedFields, recordActivity, type ActivityContext } from "../journal/activity.service";
import { pageResult } from "../../utils/pagination";
import type {
  VehicleAvailabilityQuery,
  VehicleListQuery,
  VehicleUpdate,
  VehicleWrite,
} from "./vehicule.schemas";
import { vehicleRepository } from "./vehicule.repository";

export const vehicleService = {
  async list(query: VehicleListQuery) {
    const result = await vehicleRepository.list(query);
    return {
      data: result.rows,
      pagination: pageResult(query.page, query.limit, result.total),
    };
  },

  async available(query: VehicleAvailabilityQuery) {
    return { data: await vehicleRepository.findAvailable(query) };
  },

  async get(id: number) {
    const vehicle = await vehicleRepository.findById(id);
    if (!vehicle) throw new AppError(404, "VEHICLE_NOT_FOUND", "Ce véhicule est introuvable.");
    return vehicle;
  },

  async create(input: VehicleWrite, photoUrl: string | null, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const tariffId = await vehicleRepository.createTariff(input.dailyRate, connection);
      if (tariffId === null) {
        throw new AppError(500, "VEHICLE_TARIFF_CREATE_FAILED", "La tarification du véhicule n’a pas pu être créée.");
      }
      const vehicle = await vehicleRepository.create(input, tariffId, photoUrl, connection);
      if (!vehicle) throw new AppError(500, "VEHICLE_CREATE_FAILED", "Le véhicule n’a pas pu être créé.");
      await recordActivity(connection, context, {
        action: "creation",
        module: "vehicules",
        entityId: vehicle.id,
        entityLabel: `${vehicle.brand ?? ""} ${vehicle.model ?? ""} - ${vehicle.registration ?? ""}`.trim(),
      });
      await connection.query("COMMIT");
      return vehicle;
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async update(id: number, input: VehicleUpdate, photoUrl: string | undefined, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      await vehicleRepository.lock(id, connection);
      const existing = await vehicleRepository.findById(id, connection);
      if (!existing) throw new AppError(404, "VEHICLE_NOT_FOUND", "Ce véhicule est introuvable.");

      const { dailyRate, ...vehicleFields } = input;
      if (dailyRate !== undefined && Number(dailyRate) !== Number(existing.dailyRate)) {
        if (existing.tariffId === null) {
          throw new AppError(409, "VEHICLE_TARIFF_MISSING", "Aucune tarification n’est liée à ce véhicule.");
        }
        const usageCount = await vehicleRepository.countVehiclesForTariff(existing.tariffId, connection);
        if (usageCount > 1) {
          const newTariffId = await vehicleRepository.cloneTariffWithDailyRate(
            existing.tariffId,
            dailyRate,
            connection,
          );
          if (newTariffId === null) {
            throw new AppError(409, "VEHICLE_TARIFF_MISSING", "La tarification liée à ce véhicule est introuvable.");
          }
          await vehicleRepository.assignTariff(id, newTariffId, connection);
        } else if (!(await vehicleRepository.updateTariffDailyRate(existing.tariffId, dailyRate, connection))) {
          throw new AppError(409, "VEHICLE_TARIFF_MISSING", "La tarification liée à ce véhicule est introuvable.");
        }
      }

      await vehicleRepository.update(id, vehicleFields, photoUrl, connection);
      const updated = await vehicleRepository.findById(id, connection);
      if (!updated) throw new AppError(404, "VEHICLE_NOT_FOUND", "Ce véhicule est introuvable.");
      await recordActivity(connection, context, {
        action: "modification",
        module: "vehicules",
        entityId: id,
        entityLabel: `${updated.brand ?? ""} ${updated.model ?? ""} - ${updated.registration ?? ""}`.trim(),
        details: changedFields(existing, { ...existing, ...input }, [
          "brand", "model", "registration", "status", "year", "color", "mileage", "dailyRate",
        ]),
      });
      await connection.query("COMMIT");
      return updated;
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
      await vehicleRepository.lock(id, connection);
      const vehicle = await vehicleRepository.findById(id, connection);
      if (!vehicle) throw new AppError(404, "VEHICLE_NOT_FOUND", "Ce véhicule est introuvable.");

      if (await vehicleRepository.hasReservations(id, connection)) {
        throw new AppError(
          409,
          "VEHICLE_HAS_RESERVATIONS",
          "Ce véhicule ne peut pas être supprimé : il est lié à une ou plusieurs réservations.",
        );
      }

      await vehicleRepository.delete(id, connection);
      await recordActivity(connection, context, {
        action: "suppression",
        module: "vehicules",
        entityId: id,
        entityLabel: `${vehicle.brand ?? ""} ${vehicle.model ?? ""} - ${vehicle.registration ?? ""}`.trim(),
      });
      await connection.query("COMMIT");
    } catch (error) {
      await connection.query("ROLLBACK");
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23503"
      ) {
        throw new AppError(
          409,
          "VEHICLE_HAS_RESERVATIONS",
          "Ce véhicule ne peut pas être supprimé : il est lié à une ou plusieurs réservations.",
        );
      }
      throw error;
    } finally {
      connection.release();
    }
  },
};
