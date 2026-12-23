import type { PoolClient } from "pg";
import { pool } from "../../config/database";
import { AppError } from "../../errors/app-error";
import { pageResult } from "../../utils/pagination";
import type {
  AccountHistoryQuery,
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
import { tresorerieRepository } from "./tresorerie.repository";
import { changedFields, recordActivity, type ActivityContext } from "../journal/activity.service";

async function transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

async function requireActiveAccount(id: number, client: PoolClient) {
  const account = await tresorerieRepository.lockAccount(id, client);
  if (!account) throw new AppError(404, "CASH_ACCOUNT_NOT_FOUND", "Le compte de trésorerie est introuvable.");
  if (!account.active) throw new AppError(409, "CASH_ACCOUNT_INACTIVE", "Ce compte est désactivé.");
}

async function validateExpenseReferences(input: ExpenseInput | ExpenseUpdate, client: PoolClient) {
  if (input.accountId) await requireActiveAccount(input.accountId, client);
  if (input.familyId) {
    const result = await client.query("SELECT 1 FROM public.familles_depense WHERE id_famille_depense = $1", [input.familyId]);
    if (!result.rowCount) throw new AppError(404, "EXPENSE_FAMILY_NOT_FOUND", "La famille de dépense est introuvable.");
  }
  if (input.tierId) {
    const result = await client.query("SELECT 1 FROM public.tiers WHERE tier_id = $1", [input.tierId]);
    if (!result.rowCount) throw new AppError(404, "EXPENSE_TIER_NOT_FOUND", "Le tiers sélectionné est introuvable.");
  }
}

export const tresorerieService = {
  async activePaymentAccounts() {
    return { data: await tresorerieRepository.activePaymentAccounts() };
  },

  async accounts() {
    return { data: await tresorerieRepository.accounts() };
  },

  async getAccount(id: number) {
    const account = await tresorerieRepository.account(id);
    if (!account) throw new AppError(404, "CASH_ACCOUNT_NOT_FOUND", "Le compte de trésorerie est introuvable.");
    return account;
  },

  async createAccount(input: AccountWrite, context: ActivityContext) {
    try {
      return await transaction(async (client) => {
        const id = await tresorerieRepository.createAccount(input, client);
        if (!id) throw new AppError(500, "CASH_ACCOUNT_CREATE_FAILED", "Le compte n’a pas pu être créé.");
        const account = await tresorerieRepository.account(id, client);
        if (!account) throw new AppError(500, "CASH_ACCOUNT_READ_FAILED", "Le compte créé est introuvable.");
        await recordActivity(client, context, {
          action: "creation", module: "comptes", entityId: id, entityLabel: `Compte ${account.name}`,
        });
        return account;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, "CASH_ACCOUNT_NUMBER_EXISTS", "Ce numéro de compte est déjà utilisé.");
      }
      throw error;
    }
  },

  async updateAccount(id: number, input: AccountUpdate, context: ActivityContext) {
    try {
      return await transaction(async (client) => {
        const previous = await tresorerieRepository.account(id, client);
        if (!previous) throw new AppError(404, "CASH_ACCOUNT_NOT_FOUND", "Le compte de trésorerie est introuvable.");
        const updated = await tresorerieRepository.updateAccount(id, input, client);
        if (!updated) throw new AppError(404, "CASH_ACCOUNT_NOT_FOUND", "Le compte de trésorerie est introuvable.");
        await recordActivity(client, context, {
          action: "modification",
          module: "comptes",
          entityId: id,
          entityLabel: `Compte ${updated.name}`,
          details: changedFields(previous, { ...previous, ...input }, [
            "name", "type", "openingBalance", "active",
          ]),
        });
        return updated;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, "CASH_ACCOUNT_NUMBER_EXISTS", "Ce numéro de compte est déjà utilisé.");
      }
      throw error;
    }
  },

  async deleteAccount(id: number, context: ActivityContext) {
    await transaction(async (client) => {
      const current = await tresorerieRepository.account(id, client);
      const account = await tresorerieRepository.lockAccount(id, client);
      if (!account) throw new AppError(404, "CASH_ACCOUNT_NOT_FOUND", "Le compte de trésorerie est introuvable.");
      if (await tresorerieRepository.accountHasOperations(id, client)) {
        throw new AppError(409, "CASH_ACCOUNT_HAS_OPERATIONS", "Ce compte possède des versements ou des dépenses. Désactivez-le pour conserver l’historique.");
      }
      await tresorerieRepository.deleteAccount(id, client);
      await recordActivity(client, context, {
        action: "suppression",
        module: "comptes",
        entityId: id,
        entityLabel: `Compte ${current?.name ?? id}`,
      });
    });
  },

  async accountHistory(id: number, query: AccountHistoryQuery) {
    await this.getAccount(id);
    const result = await tresorerieRepository.accountHistory(id, query.from, query.to, query.page, query.limit);
    return {
      account: await this.getAccount(id),
      data: result.rows,
      pagination: pageResult(query.page, query.limit, result.total),
      meta: result.meta,
    };
  },

  async summary(from?: string, to?: string) {
    const [accounts, summary] = await Promise.all([
      tresorerieRepository.accounts(),
      tresorerieRepository.summary(from, to),
    ]);
    return { accounts, ...summary };
  },

  async listVersements(query: VersementListQuery) {
    const result = await tresorerieRepository.listVersements(query);
    return {
      data: result.rows,
      pagination: pageResult(query.page, query.limit, result.total),
      meta: result.meta,
    };
  },

  async createVersement(input: VersementInput, context: ActivityContext) {
    return transaction(async (client) => {
      await requireActiveAccount(input.accountId, client);
      if (!await tresorerieRepository.clientExists(input.clientId, client)) {
        throw new AppError(404, "CLIENT_NOT_FOUND", "Le client sélectionné est introuvable.");
      }
      const linked = await tresorerieRepository.findReservationOrContractForPayment(input, client);
      if (linked.error === "contract") {
        throw new AppError(404, "CONTRACT_NOT_FOUND", "Le contrat associé est introuvable.");
      }
      if (linked.error === "reservation") {
        throw new AppError(404, "RESERVATION_NOT_FOUND", "La réservation associée est introuvable.");
      }
      if (linked.target && linked.target.clientId !== input.clientId) {
        throw new AppError(400, "PAYMENT_CLIENT_MISMATCH", "Le client ne correspond pas au contrat ou à la réservation.");
      }
      if (linked.target) {
        const alreadyPaid = await tresorerieRepository.linkedPaymentsTotal({
          contractId: input.contractId,
          reservationId: input.reservationId
            ?? ("reservationId" in linked.target ? linked.target.reservationId : null),
        }, client);
        if (alreadyPaid + input.amount > Number(linked.target.total)) {
          throw new AppError(409, "PAYMENT_EXCEEDS_BALANCE", "Le versement dépasse le reste à payer.");
        }
      }
      const id = await tresorerieRepository.createVersement(input, client);
      if (!id) throw new AppError(500, "PAYMENT_CREATE_FAILED", "Le versement n’a pas pu être enregistré.");
      const payment = await tresorerieRepository.byIdVersement(id, client);
      await recordActivity(client, context, {
        action: "creation",
        module: "versements",
        entityId: id,
        entityLabel: `Versement ${payment?.amount ?? input.amount} DA - ${payment?.clientName ?? input.clientId}`,
        details: { amount: input.amount, date: input.date, type: input.type },
      });
      return payment;
    });
  },

  async deleteVersement(id: number, context: ActivityContext) {
    await transaction(async (client) => {
      const versement = await tresorerieRepository.findVersementForUpdate(id, client);
      if (!versement) throw new AppError(404, "PAYMENT_NOT_FOUND", "Le versement est introuvable.");
      const payment = await tresorerieRepository.byIdVersement(id, client);
      if (!await tresorerieRepository.deleteVersement(id, client)) {
        throw new AppError(404, "PAYMENT_NOT_FOUND", "Le versement est introuvable.");
      }
      await recordActivity(client, context, {
        action: "suppression",
        module: "versements",
        entityId: id,
        entityLabel: `Versement ${payment?.amount ?? ""} DA - ${payment?.clientName ?? id}`,
      });
    });
  },

  async listExpenses(query: ExpenseListQuery) {
    const result = await tresorerieRepository.listExpenses(query);
    return {
      data: result.rows,
      totalAmount: result.amount,
      pagination: pageResult(query.page, query.limit, result.total),
      meta: result.meta,
    };
  },

  async createExpense(input: ExpenseInput, context: ActivityContext) {
    const id = await transaction(async (client) => {
      await validateExpenseReferences(input, client);
      const created = await tresorerieRepository.createExpense(input, context.actor.id, client);
      if (!created) throw new AppError(500, "EXPENSE_CREATE_FAILED", "La dépense n’a pas pu être enregistrée.");
      const expense = await tresorerieRepository.expense(created, client);
      await recordActivity(client, context, {
        action: "creation",
        module: "depenses",
        entityId: created,
        entityLabel: `Dépense ${expense?.label ?? input.label}`,
        details: { label: input.label, amount: input.amount, date: input.date, reference: input.reference },
      });
      return created;
    });
    const expense = await tresorerieRepository.expense(id);
    if (!expense) throw new AppError(500, "EXPENSE_READ_FAILED", "La dépense enregistrée est introuvable.");
    return expense;
  },

  async updateExpense(id: number, input: ExpenseUpdate, context: ActivityContext) {
    await transaction(async (client) => {
      const previous = await tresorerieRepository.expense(id, client);
      if (!previous) throw new AppError(404, "EXPENSE_NOT_FOUND", "La dépense est introuvable.");
      await validateExpenseReferences(input, client);
      const updated = await tresorerieRepository.updateExpense(id, input, client);
      if (!updated) throw new AppError(404, "EXPENSE_NOT_FOUND", "La dépense est introuvable.");
      const after = await tresorerieRepository.expense(id, client);
      await recordActivity(client, context, {
        action: "modification",
        module: "depenses",
        entityId: id,
        entityLabel: `Dépense ${after?.label ?? previous.label}`,
        details: changedFields(previous, { ...previous, ...input }, [
          "label", "description", "familyId", "amount", "date", "time", "accountId", "tierId", "reference",
        ]),
      });
    });
    const updated = await tresorerieRepository.expense(id);
    if (!updated) throw new AppError(404, "EXPENSE_NOT_FOUND", "La dépense est introuvable.");
    return updated;
  },

  async deleteExpense(id: number, context: ActivityContext) {
    await transaction(async (client) => {
      const existing = await tresorerieRepository.expense(id, client);
      if (!existing) throw new AppError(404, "EXPENSE_NOT_FOUND", "La dépense est introuvable.");
      await tresorerieRepository.deleteExpense(id, client);
      await recordActivity(client, context, {
        action: "suppression",
        module: "depenses",
        entityId: id,
        entityLabel: `Dépense ${existing.label}`,
      });
    });
  },

  async families() {
    return { data: await tresorerieRepository.families() };
  },

  async createFamily(input: FamilyInput, context: ActivityContext) {
    return transaction(async (client) => {
      const id = await tresorerieRepository.createFamily(input, client);
      if (!id) throw new AppError(500, "EXPENSE_FAMILY_CREATE_FAILED", "La famille n’a pas pu être créée.");
      await recordActivity(client, context, {
        action: "creation", module: "familles_depense", entityId: id, entityLabel: `Famille ${input.name}`,
      });
      return (await tresorerieRepository.families(client)).find((item) => item.id === id);
    });
  },

  async updateFamily(id: number, input: FamilyInput, context: ActivityContext) {
    return transaction(async (client) => {
      const previous = (await tresorerieRepository.families(client)).find((item) => item.id === id);
      if (!previous) throw new AppError(404, "EXPENSE_FAMILY_NOT_FOUND", "La famille de dépense est introuvable.");
      if (!await tresorerieRepository.updateFamily(id, input, client)) {
        throw new AppError(404, "EXPENSE_FAMILY_NOT_FOUND", "La famille de dépense est introuvable.");
      }
      await recordActivity(client, context, {
        action: "modification",
        module: "familles_depense",
        entityId: id,
        entityLabel: `Famille ${input.name}`,
        details: changedFields(previous, { ...previous, name: input.name }, ["name"]),
      });
      return (await tresorerieRepository.families(client)).find((item) => item.id === id);
    });
  },

  async deleteFamily(id: number, context: ActivityContext) {
    await transaction(async (client) => {
      const previous = (await tresorerieRepository.families(client)).find((item) => item.id === id);
      if (!previous) throw new AppError(404, "EXPENSE_FAMILY_NOT_FOUND", "La famille de dépense est introuvable.");
      const count = await tresorerieRepository.familyUsage(id, client);
      if (count) throw new AppError(409, "EXPENSE_FAMILY_IN_USE", "Cette famille est utilisée par des dépenses et ne peut pas être supprimée.");
      if (!await tresorerieRepository.deleteFamily(id, client)) {
        throw new AppError(404, "EXPENSE_FAMILY_NOT_FOUND", "La famille de dépense est introuvable.");
      }
      await recordActivity(client, context, {
        action: "suppression", module: "familles_depense", entityId: id, entityLabel: `Famille ${previous.name}`,
      });
    });
  },

  async tiers() {
    return { data: await tresorerieRepository.tiers() };
  },

  async createTier(input: TierInput, context: ActivityContext) {
    return transaction(async (client) => {
      const id = await tresorerieRepository.createTier(input, client);
      if (!id) throw new AppError(500, "EXPENSE_TIER_CREATE_FAILED", "Le tiers n’a pas pu être créé.");
      await recordActivity(client, context, {
        action: "creation", module: "tiers", entityId: id, entityLabel: `Tiers ${input.name}`,
      });
      return (await tresorerieRepository.tiers(client)).find((item) => item.id === id);
    });
  },

  async updateTier(id: number, input: TierInput, context: ActivityContext) {
    return transaction(async (client) => {
      const previous = (await tresorerieRepository.tiers(client)).find((item) => item.id === id);
      if (!previous) throw new AppError(404, "EXPENSE_TIER_NOT_FOUND", "Le tiers est introuvable.");
      if (!await tresorerieRepository.updateTier(id, input, client)) {
        throw new AppError(404, "EXPENSE_TIER_NOT_FOUND", "Le tiers est introuvable.");
      }
      await recordActivity(client, context, {
        action: "modification",
        module: "tiers",
        entityId: id,
        entityLabel: `Tiers ${input.name}`,
        details: changedFields(previous, { ...previous, name: input.name, address: input.address }, ["name", "address"]),
      });
      return (await tresorerieRepository.tiers(client)).find((item) => item.id === id);
    });
  },

  async deleteTier(id: number, context: ActivityContext) {
    await transaction(async (client) => {
      const previous = (await tresorerieRepository.tiers(client)).find((item) => item.id === id);
      if (!previous) throw new AppError(404, "EXPENSE_TIER_NOT_FOUND", "Le tiers est introuvable.");
      const count = await tresorerieRepository.tierUsage(id, client);
      if (count) throw new AppError(409, "EXPENSE_TIER_IN_USE", "Ce tiers est utilisé par des dépenses et ne peut pas être supprimé.");
      if (!await tresorerieRepository.deleteTier(id, client)) {
        throw new AppError(404, "EXPENSE_TIER_NOT_FOUND", "Le tiers est introuvable.");
      }
      await recordActivity(client, context, {
        action: "suppression", module: "tiers", entityId: id, entityLabel: `Tiers ${previous.name}`,
      });
    });
  },

  async recordReservationPayments(input: {
    clientId: number;
    reservationId: number;
    deposit: number;
    caution: number;
    accountId?: number | null;
    date: string;
  }, executor: PoolClient, context: ActivityContext) {
    const amounts = [
      { amount: input.caution, type: "avance" as const },
      { amount: input.deposit, type: "complement" as const },
    ].filter((item) => item.amount > 0);
    if (!amounts.length) return;
    if (!input.accountId) {
      throw new AppError(400, "PAYMENT_ACCOUNT_REQUIRED", "Choisissez un compte pour enregistrer l’avance et l’acompte.");
    }
    await requireActiveAccount(input.accountId, executor);
    for (const payment of amounts) {
      const id = await tresorerieRepository.recordPayment({
        ...payment,
        clientId: input.clientId,
        reservationId: input.reservationId,
        accountId: input.accountId,
        date: input.date,
      }, executor);
      if (id) await recordActivity(executor, context, {
        action: "creation",
        module: "versements",
        entityId: id,
        entityLabel: `Versement ${payment.amount} DA - Réservation ${input.reservationId}`,
        details: { amount: payment.amount, type: payment.type, date: input.date },
      });
    }
  },

  async adjustReservationPayments(input: {
    clientId: number;
    reservationId: number;
    previousDeposit: number;
    newDeposit: number;
    previousCaution: number;
    newCaution: number;
    accountId?: number | null;
    date: string;
  }, executor: PoolClient, context: ActivityContext) {
    const changes = [
      { delta: input.newCaution - input.previousCaution, type: "avance" as const },
      { delta: input.newDeposit - input.previousDeposit, type: "complement" as const },
    ].filter((item) => item.delta !== 0);
    if (!changes.length) return;
    if (!input.accountId) {
      throw new AppError(400, "PAYMENT_ACCOUNT_REQUIRED", "Choisissez un compte pour enregistrer le changement de versement.");
    }
    await requireActiveAccount(input.accountId, executor);
    for (const payment of changes) {
      const id = await tresorerieRepository.recordPayment({
        clientId: input.clientId,
        reservationId: input.reservationId,
        accountId: input.accountId,
        date: input.date,
        amount: Math.abs(payment.delta),
        type: payment.type,
        direction: payment.delta > 0 ? "entree" : "sortie",
      }, executor);
      if (id) await recordActivity(executor, context, {
        action: "creation",
        module: "versements",
        entityId: id,
        entityLabel: `Versement ${Math.abs(payment.delta)} DA - Réservation ${input.reservationId}`,
        details: { amount: Math.abs(payment.delta), type: payment.type, direction: payment.delta > 0 ? "entree" : "sortie" },
      });
    }
  },

  async recordContractAdvance(input: {
    clientId: number;
    contractId: number;
    reservationId: number | null;
    amount: number;
    accountId?: number | null;
    date: string;
  }, executor: PoolClient, context: ActivityContext) {
    if (input.reservationId || input.amount <= 0) return;
    if (!input.accountId) throw new AppError(400, "PAYMENT_ACCOUNT_REQUIRED", "Choisissez un compte pour enregistrer l’avance.");
    await requireActiveAccount(input.accountId, executor);
    const id = await tresorerieRepository.recordPayment({
      clientId: input.clientId,
      contractId: input.contractId,
      accountId: input.accountId,
      date: input.date,
      amount: input.amount,
      type: "avance",
    }, executor);
    if (id) await recordActivity(executor, context, {
      action: "creation",
      module: "versements",
      entityId: id,
      entityLabel: `Avance ${input.amount} DA - Contrat ${input.contractId}`,
      details: { amount: input.amount, type: "avance", date: input.date },
    });
  },
};
