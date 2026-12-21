import type { Request, Response } from "express";
import { activityContext } from "../journal/activity.service";
import { agenceService } from "./agence.service";
import { agencyWriteSchema } from "./agence.schemas";

export const agenceController = {
  async get(_request: Request, response: Response) {
    response.json({ data: await agenceService.get() });
  },

  async save(request: Request, response: Response) {
    const input = agencyWriteSchema.parse(request.body);
    response.json({ data: await agenceService.save(input, activityContext(request)) });
  },
};
