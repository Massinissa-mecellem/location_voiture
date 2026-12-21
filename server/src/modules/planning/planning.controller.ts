import type { Request, Response } from "express";
import { planningQuerySchema } from "./planning.schemas";
import { planningService } from "./planning.service";

export const planningController = {
  async get(req: Request, res: Response) {
    const query = planningQuerySchema.parse(req.query);
    res.json(await planningService.get(query));
  },
};
