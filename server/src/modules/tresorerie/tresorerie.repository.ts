import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import { appendInclusiveDateRange } from "../../utils/date-range";
import type {
  AccountUpdate,
  AccountWrite,
  ExpenseInput,
  ExpenseListQuery,
  ExpenseUpdate,
  FamilyInput,
  TierInput,
  VersementInput,
  VersementListQuery,
} from "./tresorerie.schemas";

export interface CashAccountRecord {
  id: number;
  name: string;
  type: "especes" | "banque" | "autre";
  openingBalance: string;
  balance: string;
  received: string;
  expenses: string;
  active: boolean;
  accountNumber: number;
  bank: string;
  branch: string;
}

export interface VersementRecord {
  id: number;
  clientId: number;
  clientName: string;
  date: string;
  amount: string;
  direction: "entree" | "sortie";
  type: string | null;
  accountId: number | null;
  accountName: string | null;
  contractId: number | null;
  reservationId: number | null;
}

export interface ExpenseRecord {
  id: number;
  label: string;
  description: string | null;
  familyId: number | null;
  familyName: string | null;
  amount: string;
  date: string;
  time: string | null;
  accountId: number | null;
  accountName: string | null;
  tierId: number | null;
  tierName: string | null;
  reference: string | null;
  createdAt: string | null;
}

const accountSelect = `
  SELECT a.compte_id AS id, a.intitule AS name, a.type,
         a.solde_initial::text AS "openingBalance",
         (a.solde_initial
           + COALESCE(v.signed_amount, 0)
           - COALESCE(d.total_amount, 0))::text AS balance,
         COALESCE(v.received_amount, 0)::text AS received,
         COALESCE(d.total_amount, 0)::text AS expenses,
         a.actif AS active, a.num_compte AS "accountNumber",
         a.banque AS bank, a.agence AS branch
  FROM public.comptes_tresorerie a
  LEFT JOIN LATERAL (
    SELECT SUM(CASE WHEN sens = 'entree' THEN montant_v ELSE -montant_v END) AS signed_amount,
           SUM(CASE WHEN sens = 'entree' THEN montant_v ELSE 0 END) AS received_amount
    FROM public.versement v WHERE v.compte_id = a.compte_id
  ) v ON true
  LEFT JOIN LATERAL (
    SELECT SUM(montant) AS total_amount
    FROM public.depense d WHERE d.compte_id = a.compte_id
  ) d ON true`;

const versementSelect = `
  SELECT v.id_versement AS id, v.client_id AS "clientId",
         concat_ws(' ', c.prenom_client, c.nom_client) AS "clientName",
         v.date_v::text AS date, v.montant_v::text AS amount, v.sens AS direction,
         v.type_versement AS type, v.compte_id AS "accountId", a.intitule AS "accountName",
         v.contrat_id AS "contractId", v.reservation_id AS "reservationId"
  FROM public.versement v
  JOIN public.client c ON c.client_id = v.client_id
  LEFT JOIN public.comptes_tresorerie a ON a.compte_id = v.compte_id`;

const expenseSelect = `
  SELECT d.id_depense AS id, d.libelle AS label, d.description,
         d.famille_depense_id AS "familyId", f.nom_famille AS "familyName",
         d.montant::text AS amount, d.date_depense::text AS date,
         d.heure_depense::text AS time, d.compte_id AS "accountId",
         a.intitule AS "accountName", d.tier_id AS "tierId",
         t.nom_tier AS "tierName", d.reference,
         d.date_c::text AS "createdAt"
  FROM public.depense d
  LEFT JOIN public.familles_depense f ON f.id_famille_depense = d.famille_depense_id
  LEFT JOIN public.comptes_tresorerie a ON a.compte_id = d.compte_id
  LEFT JOIN public.tiers t ON t.tier_id = d.tier_id`;

function addFilter(
  conditions: string[],
  values: unknown[],
  clause: (index: number) => string,
  value: unknown,
) {
  values.push(value);
  conditions.push(clause(values.length));
}

export const tresorerieRepository = {
  async activePaymentAccounts() {
    const result = await pool.query<{ id: number; name: string; active: boolean }>(
      `SELECT compte_id AS id, intitule AS name, actif AS active
       FROM public.comptes_tresorerie WHERE actif = TRUE ORDER BY intitule`,
    );
    return result.rows;
  },

  async accounts() {
    const result = await pool.query<CashAccountRecord>(
      `${accountSelect} ORDER BY a.actif DESC, a.intitule`,
    );
    return result.rows;
  },

  async account(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<CashAccountRecord>(
      `${accountSelect} WHERE a.compte_id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async createAccount(input: AccountWrite, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<{ id: number }>(
      `INSERT INTO public.comptes_tresorerie
        (intitule, type, solde_initial, num_compte, banque, agence)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING compte_id AS id`,
      [input.name, input.type, input.openingBalance, input.accountNumber, input.bank, input.branch],
    );
    return result.rows[0]?.id ?? null;
  },

  async updateAccount(id: number, input: AccountUpdate, executor: PoolClient | typeof pool = pool) {
    const columns: Record<keyof AccountUpdate, string> = {
      name: "intitule",
      type: "type",
      openingBalance: "solde_initial",
      accountNumber: "num_compte",
      bank: "banque",
      branch: "agence",
      active: "actif",
    };
    const entries = Object.entries(input).filter(([, value]) => value !== undefined) as Array<[keyof AccountUpdate, unknown]>;
    if (!entries.length) return this.account(id, executor);
    const values = entries.map(([, value]) => value);
    const setters = entries.map(([key], index) => `${columns[key]} = $${index + 1}`);
    values.push(id);
    const result = await executor.query(
      `UPDATE public.comptes_tresorerie SET ${setters.join(", ")}
       WHERE compte_id = $${values.length}`,
      values,
    );
    if (!result.rowCount) return null;
    return this.account(id, executor);
  },

  async accountHasOperations(id: number, executor: PoolClient) {
    const result = await executor.query<{ hasOperations: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM public.versement WHERE compte_id = $1)
          OR EXISTS (SELECT 1 FROM public.depense WHERE compte_id = $1) AS "hasOperations"`,
      [id],
    );
    return result.rows[0]?.hasOperations ?? false;
  },

  async deleteAccount(id: number, executor: PoolClient) {
    const result = await executor.query("DELETE FROM public.comptes_tresorerie WHERE compte_id = $1", [id]);
    return Boolean(result.rowCount);
  },

  async accountHistory(id: number, from?: string, to?: string, page = 1, limit = 10) {
    const values: unknown[] = [id];
    const conditions = ["account_id = $1"];
    appendInclusiveDateRange(conditions, values, "operation_date", { from, to });
    const where = `WHERE ${conditions.join(" AND ")}`;
    const union = `
      SELECT v.id_versement AS id, v.compte_id AS account_id, v.date_v AS operation_date, 'versement'::text AS kind,
             v.sens AS direction, v.type_versement AS label, v.montant_v::text AS amount,
             concat_ws(' ', c.prenom_client, c.nom_client) AS related_name,
             v.contrat_id AS contract_id, v.reservation_id AS reservation_id
      FROM public.versement v
      JOIN public.client c ON c.client_id = v.client_id
      WHERE v.compte_id = $1
      UNION ALL
      SELECT d.id_depense AS id, d.compte_id AS account_id,
             d.date_depense + COALESCE(d.heure_depense, time '00:00') AS operation_date,
             'depense'::text AS kind, 'sortie'::text AS direction,
             COALESCE(f.nom_famille, d.libelle) AS label, d.montant::text AS amount,
             COALESCE(t.nom_tier, d.libelle) AS related_name,
             NULL::integer AS contract_id, NULL::integer AS reservation_id
      FROM public.depense d
      LEFT JOIN public.familles_depense f ON f.id_famille_depense = d.famille_depense_id
      LEFT JOIN public.tiers t ON t.tier_id = d.tier_id
      WHERE d.compte_id = $1`;
    const count = await pool.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM (${union}) operations ${where}`,
      values,
    );
    const metaResult = await pool.query<{ dateMin: string | null; dateMax: string | null }>(
      `SELECT MIN(operation_date)::date::text AS "dateMin",
              MAX(operation_date)::date::text AS "dateMax"
       FROM (${union}) operations`,
      [id],
    );
    const pageValues = [...values, limit, (page - 1) * limit];
    const rows = await pool.query(
      `SELECT id, operation_date::text AS date, kind, direction, label,
              amount, related_name AS "relatedName", contract_id AS "contractId",
              reservation_id AS "reservationId"
       FROM (${union}) operations ${where}
       ORDER BY operation_date DESC, kind, id DESC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return {
      rows: rows.rows,
      total: Number(count.rows[0]?.total ?? 0),
      meta: {
        dateMin: metaResult.rows[0]?.dateMin ?? null,
        dateMax: metaResult.rows[0]?.dateMax ?? null,
      },
    };
  },

  async summary(from?: string, to?: string) {
    const values = [from ?? null, to ?? null];
    const totals = await pool.query(
      `SELECT
         COALESCE((SELECT SUM(CASE WHEN sens = 'entree' THEN montant_v ELSE 0 END)
                   FROM public.versement
                   WHERE ($1::date IS NULL OR date_v >= $1::date)
                     AND ($2::date IS NULL OR date_v < ($2::date + interval '1 day'))), 0)::text AS income,
         COALESCE((SELECT SUM(CASE WHEN sens = 'sortie' THEN montant_v ELSE 0 END)
                   FROM public.versement
                   WHERE ($1::date IS NULL OR date_v >= $1::date)
                     AND ($2::date IS NULL OR date_v < ($2::date + interval '1 day'))), 0)::text AS refunds,
         COALESCE((SELECT SUM(montant) FROM public.depense
                   WHERE ($1::date IS NULL OR date_depense >= $1::date)
                     AND ($2::date IS NULL OR date_depense <= $2::date)), 0)::text AS expenses,
         (COALESCE((SELECT SUM(CASE WHEN sens = 'entree' THEN montant_v ELSE -montant_v END)
                    FROM public.versement
                    WHERE ($1::date IS NULL OR date_v >= $1::date)
                      AND ($2::date IS NULL OR date_v < ($2::date + interval '1 day'))), 0)
          - COALESCE((SELECT SUM(montant) FROM public.depense
                      WHERE ($1::date IS NULL OR date_depense >= $1::date)
                        AND ($2::date IS NULL OR date_depense <= $2::date)), 0))::text AS benefit`,
      values,
    );
    const metaResult = await pool.query<{ dateMin: string | null; dateMax: string | null }>(
      `SELECT MIN(operation_date)::date::text AS "dateMin",
              MAX(operation_date)::date::text AS "dateMax"
       FROM (
         SELECT date_v::date AS operation_date FROM public.versement
         UNION ALL
         SELECT date_depense AS operation_date FROM public.depense
       ) operations`,
    );
    const byAccount = await pool.query(
      `SELECT a.compte_id AS id, a.intitule AS name,
              COALESCE(v.income, 0)::text AS income,
              COALESCE(d.expenses, 0)::text AS expenses,
              (COALESCE(v.signed, 0) - COALESCE(d.total, 0))::text AS "periodNet"
       FROM public.comptes_tresorerie a
       LEFT JOIN LATERAL (
         SELECT SUM(CASE WHEN sens = 'entree' THEN montant_v ELSE -montant_v END) AS signed,
                SUM(CASE WHEN sens = 'entree' THEN montant_v ELSE 0 END) AS income
         FROM public.versement v
         WHERE v.compte_id = a.compte_id
           AND ($1::date IS NULL OR v.date_v >= $1::date)
           AND ($2::date IS NULL OR v.date_v < ($2::date + interval '1 day'))
       ) v ON true
       LEFT JOIN LATERAL (
         SELECT SUM(montant) AS total, SUM(montant) AS expenses
         FROM public.depense d
         WHERE d.compte_id = a.compte_id
           AND ($1::date IS NULL OR d.date_depense >= $1::date)
           AND ($2::date IS NULL OR d.date_depense <= $2::date)
       ) d ON true
       ORDER BY a.intitule`,
      values,
    );
    const byFamily = await pool.query(
      `SELECT f.id_famille_depense AS id, COALESCE(f.nom_famille, 'Sans famille') AS name,
              SUM(d.montant)::text AS amount
       FROM public.depense d
       LEFT JOIN public.familles_depense f ON f.id_famille_depense = d.famille_depense_id
       WHERE ($1::date IS NULL OR d.date_depense >= $1::date)
         AND ($2::date IS NULL OR d.date_depense <= $2::date)
       GROUP BY f.id_famille_depense, f.nom_famille
       ORDER BY SUM(d.montant) DESC`,
      values,
    );
    return {
      totals: totals.rows[0],
      byAccount: byAccount.rows,
      byFamily: byFamily.rows,
      meta: {
        dateMin: metaResult.rows[0]?.dateMin ?? null,
        dateMax: metaResult.rows[0]?.dateMax ?? null,
      },
    };
  },

  async listVersements(query: VersementListQuery) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    appendInclusiveDateRange(conditions, values, "v.date_v", {
      from: query.from,
      to: query.to,
    });
    if (query.clientId) addFilter(conditions, values, (i) => `v.client_id = $${i}`, query.clientId);
    if (query.accountId) addFilter(conditions, values, (i) => `v.compte_id = $${i}`, query.accountId);
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const count = await pool.query<{
      total: string;
      dateMin: string | null;
      dateMax: string | null;
    }>(
      `SELECT count(*)::text AS total,
              (SELECT MIN(date_v)::date::text FROM public.versement) AS "dateMin",
              (SELECT MAX(date_v)::date::text FROM public.versement) AS "dateMax"
       FROM public.versement v ${where}`, values,
    );
    const meta = {
      dateMin: count.rows[0]?.dateMin ?? null,
      dateMax: count.rows[0]?.dateMax ?? null,
    };
    const pageValues = [...values, query.limit, (query.page - 1) * query.limit];
    const rows = await pool.query<VersementRecord>(
      `${versementSelect} ${where}
       ORDER BY v.date_v DESC, v.id_versement DESC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return { rows: rows.rows, total: Number(count.rows[0]?.total ?? 0), meta };
  },

  async createVersement(input: VersementInput, executor: PoolClient) {
    const result = await executor.query<{ id: number }>(
      `INSERT INTO public.versement
        (client_id, date_v, montant_v, compte_id, contrat_id, reservation_id, type_versement, sens)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7, 'entree')
       RETURNING id_versement AS id`,
      [input.clientId, input.date, input.amount, input.accountId, input.contractId, input.reservationId, input.type],
    );
    return result.rows[0]?.id ?? null;
  },

  async recordPayment(input: {
    clientId: number;
    date: string;
    amount: number;
    accountId: number;
    contractId?: number | null;
    reservationId?: number | null;
    type: "avance" | "complement" | "solde" | "autre";
    direction?: "entree" | "sortie";
  }, executor: PoolClient) {
    if (input.amount <= 0) return null;
    const result = await executor.query<{ id: number }>(
      `INSERT INTO public.versement
        (client_id, date_v, montant_v, compte_id, contrat_id, reservation_id, type_versement, sens)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8)
       RETURNING id_versement AS id`,
      [
        input.clientId, input.date, input.amount, input.accountId, input.contractId ?? null,
        input.reservationId ?? null, input.type, input.direction ?? "entree",
      ],
    );
    return result.rows[0]?.id ?? null;
  },

  async listExpenses(query: ExpenseListQuery) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    appendInclusiveDateRange(conditions, values, "d.date_depense", {
      from: query.from,
      to: query.to,
    });
    if (query.familyId) addFilter(conditions, values, (i) => `d.famille_depense_id = $${i}`, query.familyId);
    if (query.accountId) addFilter(conditions, values, (i) => `d.compte_id = $${i}`, query.accountId);
    if (query.tierId) addFilter(conditions, values, (i) => `d.tier_id = $${i}`, query.tierId);
    if (query.q) {
      values.push(`%${query.q}%`);
      conditions.push(`(d.libelle ILIKE $${values.length} OR d.reference ILIKE $${values.length})`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const count = await pool.query<{
      total: string;
      amount: string;
      dateMin: string | null;
      dateMax: string | null;
    }>(
      `SELECT count(*)::text AS total, COALESCE(SUM(d.montant), 0)::text AS amount,
              (SELECT MIN(date_depense)::text FROM public.depense) AS "dateMin",
              (SELECT MAX(date_depense)::text FROM public.depense) AS "dateMax"
       FROM public.depense d ${where}`,
      values,
    );
    const orderColumns = { date: "d.date_depense", amount: "d.montant", label: "d.libelle", reference: "d.reference" };
    const orderColumn = orderColumns[query.sort];
    const pageValues = [...values, query.limit, (query.page - 1) * query.limit];
    const rows = await pool.query<ExpenseRecord>(
      `${expenseSelect} ${where}
       ORDER BY ${orderColumn} ${query.order === "asc" ? "ASC" : "DESC"} NULLS LAST, d.id_depense DESC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return {
      rows: rows.rows,
      total: Number(count.rows[0]?.total ?? 0),
      amount: count.rows[0]?.amount ?? "0",
      meta: {
        dateMin: count.rows[0]?.dateMin ?? null,
        dateMax: count.rows[0]?.dateMax ?? null,
      },
    };
  },

  async expense(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<ExpenseRecord>(`${expenseSelect} WHERE d.id_depense = $1`, [id]);
    return result.rows[0] ?? null;
  },

  async createExpense(input: ExpenseInput, userId: number | null, executor: PoolClient) {
    const result = await executor.query<{ id: number }>(
      `INSERT INTO public.depense
        (libelle, description, famille_depense_id, montant, date_depense, heure_depense,
         compte_id, tier_id, user_id, reference)
       VALUES ($1, $2, $3, $4, $5::date, $6::time, $7, $8, $9, $10)
       RETURNING id_depense AS id`,
      [
        input.label, input.description ?? null, input.familyId ?? null, input.amount, input.date,
        input.time ?? null, input.accountId ?? null, input.tierId ?? null, userId, input.reference ?? null,
      ],
    );
    return result.rows[0]?.id ?? null;
  },

  async updateExpense(id: number, input: ExpenseUpdate, executor: PoolClient) {
    const columns: Record<keyof ExpenseUpdate, string> = {
      label: "libelle",
      description: "description",
      familyId: "famille_depense_id",
      amount: "montant",
      date: "date_depense",
      time: "heure_depense",
      accountId: "compte_id",
      tierId: "tier_id",
      reference: "reference",
    };
    const entries = Object.entries(input).filter(([, value]) => value !== undefined) as Array<[keyof ExpenseUpdate, unknown]>;
    if (!entries.length) return this.expense(id);
    const values = entries.map(([, value]) => value);
    const setters = entries.map(([key], index) => {
      const cast = key === "date" ? "::date" : key === "time" ? "::time" : "";
      return `${columns[key]} = $${index + 1}${cast}`;
    });
    setters.push("date_mod = CURRENT_TIMESTAMP");
    values.push(id);
    const result = await executor.query(
      `UPDATE public.depense SET ${setters.join(", ")} WHERE id_depense = $${values.length}`,
      values,
    );
    return Boolean(result.rowCount);
  },

  async deleteExpense(id: number, executor: PoolClient) {
    const result = await executor.query("DELETE FROM public.depense WHERE id_depense = $1", [id]);
    return Boolean(result.rowCount);
  },

  async families(executor: PoolClient | typeof pool = pool) {
    const result = await executor.query(
      `SELECT f.id_famille_depense AS id, f.nom_famille AS name,
              count(d.id_depense)::int AS "expenseCount"
       FROM public.familles_depense f
       LEFT JOIN public.depense d ON d.famille_depense_id = f.id_famille_depense
       GROUP BY f.id_famille_depense
       ORDER BY f.nom_famille NULLS LAST`,
    );
    return result.rows;
  },

  async createFamily(input: FamilyInput, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<{ id: number }>(
      "INSERT INTO public.familles_depense (nom_famille) VALUES ($1) RETURNING id_famille_depense AS id",
      [input.name],
    );
    return result.rows[0]?.id ?? null;
  },

  async updateFamily(id: number, input: FamilyInput, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query(
      "UPDATE public.familles_depense SET nom_famille = $1 WHERE id_famille_depense = $2",
      [input.name, id],
    );
    return Boolean(result.rowCount);
  },

  async familyUsage(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.depense WHERE famille_depense_id = $1",
      [id],
    );
    return result.rows[0]?.count ?? 0;
  },

  async deleteFamily(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query("DELETE FROM public.familles_depense WHERE id_famille_depense = $1", [id]);
    return Boolean(result.rowCount);
  },

  async tiers(executor: PoolClient | typeof pool = pool) {
    const result = await executor.query(
      `SELECT t.tier_id AS id, t.nom_tier AS name, t.adresse AS address,
              t.telephone AS phone, t.email, count(d.id_depense)::int AS "expenseCount"
       FROM public.tiers t
       LEFT JOIN public.depense d ON d.tier_id = t.tier_id
       GROUP BY t.tier_id
       ORDER BY t.nom_tier`,
    );
    return result.rows;
  },

  async createTier(input: TierInput, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<{ id: number }>(
      `INSERT INTO public.tiers (nom_tier, adresse, telephone, email)
       VALUES ($1, $2, $3, $4) RETURNING tier_id AS id`,
      [input.name, input.address, input.phone ?? null, input.email ?? null],
    );
    return result.rows[0]?.id ?? null;
  },

  async updateTier(id: number, input: TierInput, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query(
      `UPDATE public.tiers SET nom_tier = $1, adresse = $2, telephone = $3, email = $4
       WHERE tier_id = $5`,
      [input.name, input.address, input.phone ?? null, input.email ?? null, id],
    );
    return Boolean(result.rowCount);
  },

  async tierUsage(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.depense WHERE tier_id = $1",
      [id],
    );
    return result.rows[0]?.count ?? 0;
  },

  async deleteTier(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query("DELETE FROM public.tiers WHERE tier_id = $1", [id]);
    return Boolean(result.rowCount);
  },

  async lockAccount(id: number, executor: PoolClient) {
    const result = await executor.query<{ id: number; active: boolean }>(
      "SELECT compte_id AS id, actif AS active FROM public.comptes_tresorerie WHERE compte_id = $1 FOR UPDATE",
      [id],
    );
    return result.rows[0] ?? null;
  },

  async clientExists(id: number, executor: PoolClient) {
    const result = await executor.query("SELECT 1 FROM public.client WHERE client_id = $1", [id]);
    return result.rowCount === 1;
  },

  async contractPaymentTarget(id: number, executor: PoolClient) {
    const result = await executor.query<{ clientId: number; reservationId: number | null; total: string }>(
      `SELECT client_id AS "clientId", reserv_id AS "reservationId", montant_total::text AS total
       FROM public.contrats WHERE id_contrat = $1 FOR UPDATE`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async reservationPaymentTarget(id: number, executor: PoolClient) {
    const result = await executor.query<{ clientId: number; total: string }>(
      `SELECT client_id AS "clientId", montant_total::text AS total
       FROM public.reservations WHERE reserv_id = $1 FOR UPDATE`,
      [id],
    );
    return result.rows[0] ?? null;
  },

  async linkedPaymentsTotal(input: {
    contractId?: number | null;
    reservationId?: number | null;
  }, executor: PoolClient) {
    const result = await executor.query<{ total: string }>(
      `SELECT COALESCE(SUM(CASE WHEN sens = 'entree' THEN montant_v ELSE -montant_v END), 0)::text AS total
       FROM public.versement
       WHERE ($1::integer IS NOT NULL AND contrat_id = $1)
          OR ($2::integer IS NOT NULL AND reservation_id = $2)`,
      [input.contractId ?? null, input.reservationId ?? null],
    );
    return Number(result.rows[0]?.total ?? 0);
  },

  async listClientPayments(clientId: number, accountId: number, from: string, executor: PoolClient) {
    const result = await executor.query(
      `SELECT id_versement AS id, montant_v::text AS amount, type_versement AS type, sens AS direction
       FROM public.versement
       WHERE client_id = $1 AND compte_id = $2 AND date_v::date = $3::date
       ORDER BY id_versement FOR UPDATE`,
      [clientId, accountId, from],
    );
    return result.rows;
  },

  async byIdVersement(id: number, executor: PoolClient | typeof pool = pool) {
    const result = await executor.query<VersementRecord>(`${versementSelect} WHERE v.id_versement = $1`, [id]);
    return result.rows[0] ?? null;
  },

  async findVersementForUpdate(id: number, executor: PoolClient) {
    const result = await executor.query(
      "SELECT id_versement AS id, compte_id AS \"accountId\" FROM public.versement WHERE id_versement = $1 FOR UPDATE",
      [id],
    );
    return result.rows[0] ?? null;
  },

  async deleteVersement(id: number, executor: PoolClient) {
    const result = await executor.query("DELETE FROM public.versement WHERE id_versement = $1", [id]);
    return Boolean(result.rowCount);
  },

  async findReservationOrContractForPayment(input: VersementInput, executor: PoolClient) {
    if (input.contractId) {
      const target = await this.contractPaymentTarget(input.contractId, executor);
      if (!target) return { error: "contract" as const };
      return { target, reservationId: null };
    }
    if (input.reservationId) {
      const target = await this.reservationPaymentTarget(input.reservationId, executor);
      if (!target) return { error: "reservation" as const };
      return { target, reservationId: input.reservationId };
    }
    return { target: null, reservationId: null };
  },
};
