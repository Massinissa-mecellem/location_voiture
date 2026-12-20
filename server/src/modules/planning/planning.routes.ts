import { Router } from "express";
import { planningController } from "./planning.controller";

export const planningRoutes = Router();

planningRoutes.get("/", planningController.get);
