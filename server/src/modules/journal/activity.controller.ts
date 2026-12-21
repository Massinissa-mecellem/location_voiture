import type { Request, Response } from "express";
import { activityContext } from "./activity.service";
import { activityFilterSchema, activityListSchema } from "./activity.schemas";
import { createActivityReportPdf } from "./activity.pdf";
import { activityLogService } from "./journal.service";

export const activityController = {
  async list(request: Request, response: Response) {
    const query = activityListSchema.parse(request.query);
    response.json(await activityLogService.list(query));
  },

  async options(_request: Request, response: Response) {
    response.json({ data: await activityLogService.options() });
  },

  async exportPdf(request: Request, response: Response) {
    const filters = activityFilterSchema.parse(request.query);
    const report = await activityLogService.export(filters, activityContext(request));
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader("Content-Disposition", "attachment; filename=\"bilan-activite.pdf\"");
    createActivityReportPdf(
      report.rows,
      report.filters,
      report.generatedAt,
      report.generatedBy,
      response,
    );
  },
};
