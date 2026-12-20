import { Router } from "express";
import { contractController } from "./contract.controller";

export const contractRoutes = Router();

contractRoutes.get("/", contractController.list);
contractRoutes.get("/vehicules-disponibles", contractController.availableVehicles);
contractRoutes.get("/tarifications", contractController.tariffs);
contractRoutes.get("/:id/pdf", contractController.pdf);
contractRoutes.get("/:id", contractController.get);
contractRoutes.post("/", contractController.create);
contractRoutes.patch("/:id/annulation", contractController.cancel);
contractRoutes.patch("/:id", contractController.update);
contractRoutes.delete("/:id", contractController.delete);
