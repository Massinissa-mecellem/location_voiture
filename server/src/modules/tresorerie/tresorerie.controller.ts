import type { Request, Response } from "express";
import { parseId } from "../../utils/parse-id";
import {
  accountHistorySchema,
  accountUpdateSchema,
  accountWriteSchema,
  expenseListSchema,
  expenseSchema,
  expenseUpdateSchema,
  familySchema,
  summaryQuerySchema,
  tierSchema,
  versementListSchema,
  versementSchema,
} from "./tresorerie.schemas";
import { tresorerieService } from "./tresorerie.service";
import { activityContext } from "../journal/activity.service";

export const tresorerieController = {
  async accounts(_req: Request, res: Response) {
    res.json(await tresorerieService.accounts());
  },

  async activePaymentAccounts(_req: Request, res: Response) {
    res.json(await tresorerieService.activePaymentAccounts());
  },

  async createAccount(req: Request, res: Response) {
    res.status(201).json({ data: await tresorerieService.createAccount(accountWriteSchema.parse(req.body), activityContext(req)) });
  },

  async updateAccount(req: Request<{ id: string }>, res: Response) {
    res.json({ data: await tresorerieService.updateAccount(
      parseId(req.params.id), accountUpdateSchema.parse(req.body), activityContext(req),
    ) });
  },

  async deleteAccount(req: Request<{ id: string }>, res: Response) {
    await tresorerieService.deleteAccount(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },

  async accountHistory(req: Request<{ id: string }>, res: Response) {
    const query = accountHistorySchema.parse(req.query);
    res.json(await tresorerieService.accountHistory(parseId(req.params.id), query));
  },

  async summary(req: Request, res: Response) {
    const query = summaryQuerySchema.parse(req.query);
    res.json(await tresorerieService.summary(query.from, query.to));
  },

  async listVersements(req: Request, res: Response) {
    res.json(await tresorerieService.listVersements(versementListSchema.parse(req.query)));
  },

  async createVersement(req: Request, res: Response) {
    res.status(201).json({ data: await tresorerieService.createVersement(versementSchema.parse(req.body), activityContext(req)) });
  },

  async expenses(req: Request, res: Response) {
    res.json(await tresorerieService.listExpenses(expenseListSchema.parse(req.query)));
  },

  async createExpense(req: Request, res: Response) {
    res.status(201).json({ data: await tresorerieService.createExpense(expenseSchema.parse(req.body), activityContext(req)) });
  },

  async updateExpense(req: Request<{ id: string }>, res: Response) {
    res.json({ data: await tresorerieService.updateExpense(
      parseId(req.params.id), expenseUpdateSchema.parse(req.body), activityContext(req),
    ) });
  },

  async deleteExpense(req: Request<{ id: string }>, res: Response) {
    await tresorerieService.deleteExpense(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },

  async families(_req: Request, res: Response) {
    res.json(await tresorerieService.families());
  },

  async createFamily(req: Request, res: Response) {
    res.status(201).json({ data: await tresorerieService.createFamily(familySchema.parse(req.body), activityContext(req)) });
  },

  async updateFamily(req: Request<{ id: string }>, res: Response) {
    res.json({ data: await tresorerieService.updateFamily(parseId(req.params.id), familySchema.parse(req.body), activityContext(req)) });
  },

  async deleteFamily(req: Request<{ id: string }>, res: Response) {
    await tresorerieService.deleteFamily(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },

  async tiers(_req: Request, res: Response) {
    res.json(await tresorerieService.tiers());
  },

  async createTier(req: Request, res: Response) {
    res.status(201).json({ data: await tresorerieService.createTier(tierSchema.parse(req.body), activityContext(req)) });
  },

  async updateTier(req: Request<{ id: string }>, res: Response) {
    res.json({ data: await tresorerieService.updateTier(parseId(req.params.id), tierSchema.parse(req.body), activityContext(req)) });
  },

  async deleteTier(req: Request<{ id: string }>, res: Response) {
    await tresorerieService.deleteTier(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },
};
