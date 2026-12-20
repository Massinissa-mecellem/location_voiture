import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import { appendInclusiveDateRange } from "../../utils/date-range";
import type { ActivityFilter, ActivityListQuery } from "./activity.schemas";

export interface ActivityRecord {
  id: number;
  userId: number | null;
  userName: string;
  action: string;
  module: string;
  entityId: string | null;
  entityLabel: string;
  details: Record<string, unknown>;
  dateAction: string;
}

function activityWhere(filter: ActivityFilter) {
  const values: unknown[] = [];
  const conditions: string[] = [];
  appendInclusiveDateRange(conditions, values, "j.date_action", {
    from: filter.from,
    to: filter.to,
  }, true);
  if (filter.userId) {
    values.push(filter.userId);
    conditions.push(`j.user_id = $${values.length}`);
  }
  if (filter.module) {
    values.push(filter.module);
    conditions.push(`j.module = $${values.length}`);
  }
  if (filter.action) {
    values.push(filter.action);
    conditions.push(`j.action = $${values.length}`);
  }
  if (filter.q) {
    values.push(`%${filter.q}%`);
    conditions.push(`(
      j.user_nom ILIKE $${values.length}
      OR j.entite_libelle ILIKE $${values.length}
      OR j.module ILIKE $${values.length}
      OR j.details::text ILIKE $${values.length}
    )`);
  }
  return {
    where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "",
    values,
  };
}

const fields = `
  j.id,
  j.user_id AS "userId",
  j.user_nom AS "userName",
  j.action,
  j.module,
  j.entite_id AS "entityId",
  j.entite_libelle AS "entityLabel",
  j.details,
  j.date_action::text AS "dateAction"`;

export const activityRepository = {
  async list(query: ActivityListQuery) {
    const { where, values } = activityWhere(query);
    const countResult = await pool.query<{
      total: string;
      dateMin: string | null;
      dateMax: string | null;
    }>(
      `SELECT count(*)::text AS total,
              (SELECT MIN(date_action AT TIME ZONE 'Africa/Algiers')::date::text FROM public.journal_activite) AS "dateMin",
              (SELECT MAX(date_action AT TIME ZONE 'Africa/Algiers')::date::text FROM public.journal_activite) AS "dateMax"
       FROM public.journal_activite j ${where}`,
      values,
    );
    const pageValues = [...values, query.limit, (query.page - 1) * query.limit];
    const rows = await pool.query<ActivityRecord>(
      `SELECT ${fields} FROM public.journal_activite j ${where}
       ORDER BY j.date_action DESC, j.id DESC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return {
      rows: rows.rows,
      total: Number(countResult.rows[0]?.total ?? 0),
      meta: {
        dateMin: countResult.rows[0]?.dateMin ?? null,
        dateMax: countResult.rows[0]?.dateMax ?? null,
      },
    };
  },

  async options() {
    const [users, modules, actions] = await Promise.all([
      pool.query<{ id: number; name: string }>(
        `SELECT user_id AS id, MAX(user_nom) AS name
         FROM public.journal_activite WHERE user_id IS NOT NULL
         GROUP BY user_id ORDER BY name`,
      ),
      pool.query<{ value: string }>("SELECT DISTINCT module AS value FROM public.journal_activite ORDER BY module"),
      pool.query<{ value: string }>("SELECT DISTINCT action AS value FROM public.journal_activite ORDER BY action"),
    ]);
    return {
      users: users.rows,
      modules: modules.rows.map((row) => row.value),
      actions: actions.rows.map((row) => row.value),
    };
  },

  async countForExport(filter: ActivityFilter, executor: PoolClient) {
    const { where, values } = activityWhere(filter);
    const result = await executor.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM public.journal_activite j ${where}`,
      values,
    );
    return Number(result.rows[0]?.total ?? 0);
  },

  async listForExport(filter: ActivityFilter, excludeId: number | null, executor: PoolClient) {
    const { where, values } = activityWhere(filter);
    let exclusion = "";
    if (excludeId !== null) {
      values.push(excludeId);
      exclusion = `${where ? "AND" : "WHERE"} j.id <> $${values.length}`;
    }
    const result = await executor.query<ActivityRecord>(
      `SELECT ${fields} FROM public.journal_activite j ${where}
       ${exclusion}
       ORDER BY j.date_action DESC, j.id DESC`,
      values,
    );
    return result.rows;
  },
};
