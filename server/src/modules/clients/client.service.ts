import { pool } from "../../config/database";
import { AppError } from "../../errors/app-error";
import { changedFields, recordActivity, type ActivityContext } from "../journal/activity.service";
import { pageResult } from "../../utils/pagination";
import type { ClientListQuery, ClientUpdate, ClientWrite } from "./client.schemas";
import { clientRepository } from "./client.repository";

export const clientService = {
  async list(query: ClientListQuery) {
    const result = await clientRepository.list(query);
    return {
      data: result.rows,
      pagination: pageResult(query.page, query.limit, result.total),
    };
  },

  async get(id: number) {
    const client = await clientRepository.findById(id);
    if (!client) throw new AppError(404, "CLIENT_NOT_FOUND", "Ce client est introuvable.");
    return client;
  },

  async create(input: ClientWrite, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const client = await clientRepository.create(input, connection);
      if (!client) throw new AppError(500, "CLIENT_CREATE_FAILED", "Le client n’a pas pu être créé.");
      await recordActivity(connection, context, {
        action: "creation",
        module: "clients",
        entityId: client.id,
        entityLabel: `Client ${client.firstName ?? ""} ${client.lastName}`.trim(),
      });
      await connection.query("COMMIT");
      return client;
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },

  async update(id: number, input: ClientUpdate, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const previous = await clientRepository.findById(id, connection);
      if (!previous) throw new AppError(404, "CLIENT_NOT_FOUND", "Ce client est introuvable.");
      const client = await clientRepository.update(id, input, connection);
      if (!client) throw new AppError(404, "CLIENT_NOT_FOUND", "Ce client est introuvable.");
      await recordActivity(connection, context, {
        action: "modification",
        module: "clients",
        entityId: id,
        entityLabel: `Client ${client.firstName ?? ""} ${client.lastName}`.trim(),
        details: changedFields(previous, { ...previous, ...input }, [
          "firstName", "lastName", "birthDate", "phone", "email", "address", "city",
        ]),
      });
      await connection.query("COMMIT");
      return client;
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
      const client = await clientRepository.findById(id, connection);
      if (!client) throw new AppError(404, "CLIENT_NOT_FOUND", "Ce client est introuvable.");

      const activeCount = await clientRepository.countActiveReservations(id, connection);
      if (activeCount > 0) {
        throw new AppError(
          409,
          "CLIENT_HAS_ACTIVE_RESERVATIONS",
          "Ce client ne peut pas être supprimé : il possède des réservations actives.",
        );
      }

      const reservationCount = await clientRepository.countReservations(id, connection);
      if (reservationCount > 0) {
        throw new AppError(
          409,
          "CLIENT_HAS_RESERVATIONS",
          "Ce client est lié à des réservations. Supprimez ou conservez ces réservations avant de supprimer le client.",
        );
      }

      await clientRepository.delete(id, connection);
      await recordActivity(connection, context, {
        action: "suppression",
        module: "clients",
        entityId: id,
        entityLabel: `Client ${client.firstName ?? ""} ${client.lastName}`.trim(),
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
