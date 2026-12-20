import type { Request, Response } from "express";
import { parseId } from "../../utils/parse-id";
import { clientListQuerySchema, clientUpdateSchema, clientWriteSchema } from "./client.schemas";
import { clientService } from "./client.service";
import { activityContext } from "../journal/activity.service";

export const clientController = {
  async list(req: Request, res: Response) {
    const query = clientListQuerySchema.parse(req.query);
    const result = await clientService.list(query);
    res.json(result);
  },

  async get(req: Request<{ id: string }>, res: Response) {
    res.json({ data: await clientService.get(parseId(req.params.id)) });
  },

  async create(req: Request, res: Response) {
    const input = clientWriteSchema.parse(req.body);
    res.status(201).json({ data: await clientService.create(input, activityContext(req)) });
  },

  async update(req: Request<{ id: string }>, res: Response) {
    const input = clientUpdateSchema.parse(req.body);
    res.json({ data: await clientService.update(parseId(req.params.id), input, activityContext(req)) });
  },

  async delete(req: Request<{ id: string }>, res: Response) {
    await clientService.delete(parseId(req.params.id), activityContext(req));
    res.status(204).end();
  },
};
