import { pool } from "../../config/database";
import { AppError } from "../../errors/app-error";
import { pageResult } from "../../utils/pagination";
import { recordActivity, type ActivityContext } from "./activity.service";
import type { ActivityFilter, ActivityListQuery } from "./activity.schemas";
import { activityRepository } from "./activity.repository";

const EXPORT_LIMIT = 5000;

export const activityLogService = {
  async list(query: ActivityListQuery) {
    const result = await activityRepository.list(query);
    return {
      data: result.rows,
      pagination: pageResult(query.page, query.limit, result.total),
      meta: result.meta,
    };
  },

  async options() {
    return activityRepository.options();
  },

  async export(filter: ActivityFilter, context: ActivityContext) {
    const connection = await pool.connect();
    try {
      await connection.query("BEGIN");
      const count = await activityRepository.countForExport(filter, connection);
      if (count > EXPORT_LIMIT) {
        throw new AppError(413, "ACTIVITY_EXPORT_TOO_LARGE", `Le bilan dépasse la limite de ${EXPORT_LIMIT} lignes. Affinez les filtres.`);
      }
      const exportId = await recordActivity(connection, context, {
        action: "export",
        module: "journal",
        entityLabel: "Bilan d’activité",
        details: {
          from: filter.from ?? null,
          to: filter.to ?? null,
          userId: filter.userId ?? null,
          module: filter.module ?? null,
          action: filter.action ?? null,
          search: filter.q ?? null,
        },
      });
      const rows = await activityRepository.listForExport(filter, exportId, connection);
      await connection.query("COMMIT");
      return {
        rows,
        filters: filter,
        generatedAt: new Date().toISOString(),
        generatedBy: context.actor.name,
      };
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  },
};
