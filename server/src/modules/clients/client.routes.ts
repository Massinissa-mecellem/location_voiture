import { Router } from "express";
import { clientController } from "./client.controller";

export const clientRoutes = Router();

clientRoutes.get("/", clientController.list);
clientRoutes.get("/:id", clientController.get);
clientRoutes.post("/", clientController.create);
clientRoutes.patch("/:id", clientController.update);
clientRoutes.delete("/:id", clientController.delete);
