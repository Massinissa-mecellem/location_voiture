import { Router } from "express";
import { reservationController } from "./reservation.controller";

export const reservationRoutes = Router();

reservationRoutes.get("/", reservationController.list);
reservationRoutes.get("/:id/contrat", reservationController.contract);
reservationRoutes.get("/:id/contrat.pdf", reservationController.contractPdf);
reservationRoutes.get("/:id", reservationController.get);
reservationRoutes.post("/", reservationController.create);
reservationRoutes.patch("/:id", reservationController.update);
reservationRoutes.delete("/:id", reservationController.delete);
