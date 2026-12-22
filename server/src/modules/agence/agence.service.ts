import { pool } from "../../config/database";
import { AppError } from "../../errors/app-error";
import type { ActivityContext } from "../journal/activity.service";
import { recordActivity } from "../journal/activity.service";
import { agenceRepository } from "./agence.repository";
import type { AgencyWriteInput } from "./agence.schemas";

export const agenceService = {
  get() {
    return agenceRepository.find();
  },

  async save(input: AgencyWriteInput, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const agency = await agenceRepository.save(input, connection);
      if (!agency) throw new AppError(500, "AGENCY_SAVE_FAILED", "Les paramètres de l’agence n’ont pas pu être enregistrés.");
      await recordActivity(connection, context, {
        action: "modification",
        module: "agence",
        entityId: agency.id,
        entityLabel: agency.name,
        details: { updatedFields: Object.keys(input) },
      });
      await connection.query("COMMIT");
      return agency;
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },
};
