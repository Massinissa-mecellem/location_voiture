import { Router } from "express";
import { activityController } from "./activity.controller";

export const activityRoutes = Router();

activityRoutes.get("/options", activityController.options);
activityRoutes.get("/export.pdf", activityController.exportPdf);
activityRoutes.get("/", activityController.list);
