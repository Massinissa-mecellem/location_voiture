import { Router } from "express";
import { requireRole } from "../auth/auth.middleware";
import { agenceController } from "./agence.controller";

export const agenceRoutes = Router();

agenceRoutes.use(requireRole("administrateur"));
agenceRoutes.get("/", agenceController.get);
agenceRoutes.put("/", agenceController.save);
