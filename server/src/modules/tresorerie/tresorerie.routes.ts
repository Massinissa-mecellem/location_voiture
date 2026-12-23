import { Router } from "express";
import { tresorerieController } from "./tresorerie.controller";
import { requireRole } from "../auth/auth.middleware";

export const tresorerieRoutes = Router();

tresorerieRoutes.get("/comptes/actifs-paiement", tresorerieController.activePaymentAccounts);
tresorerieRoutes.use(requireRole("administrateur"));
tresorerieRoutes.get("/comptes", tresorerieController.accounts);
tresorerieRoutes.post("/comptes", tresorerieController.createAccount);
tresorerieRoutes.patch("/comptes/:id", tresorerieController.updateAccount);
tresorerieRoutes.delete("/comptes/:id", tresorerieController.deleteAccount);
tresorerieRoutes.get("/comptes/:id/operations", tresorerieController.accountHistory);
tresorerieRoutes.get("/resume", tresorerieController.summary);
tresorerieRoutes.get("/versements", tresorerieController.listVersements);
tresorerieRoutes.post("/versements", tresorerieController.createVersement);
tresorerieRoutes.get("/depenses", tresorerieController.expenses);
tresorerieRoutes.post("/depenses", tresorerieController.createExpense);
tresorerieRoutes.patch("/depenses/:id", tresorerieController.updateExpense);
tresorerieRoutes.delete("/depenses/:id", tresorerieController.deleteExpense);
tresorerieRoutes.get("/familles", tresorerieController.families);
tresorerieRoutes.post("/familles", tresorerieController.createFamily);
tresorerieRoutes.patch("/familles/:id", tresorerieController.updateFamily);
tresorerieRoutes.delete("/familles/:id", tresorerieController.deleteFamily);
tresorerieRoutes.get("/tiers", tresorerieController.tiers);
tresorerieRoutes.post("/tiers", tresorerieController.createTier);
tresorerieRoutes.patch("/tiers/:id", tresorerieController.updateTier);
tresorerieRoutes.delete("/tiers/:id", tresorerieController.deleteTier);
