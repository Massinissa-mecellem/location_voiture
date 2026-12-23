import { Router } from "express";
import { attachAuthUser, requireRole } from "./auth.middleware";
import { authController } from "./auth.controller";

export const authRoutes = Router();

authRoutes.get("/bootstrap-status", authController.bootstrapStatus);
authRoutes.post("/bootstrap", authController.bootstrap);
authRoutes.post("/login", authController.login);
authRoutes.get("/me", attachAuthUser, authController.me);
authRoutes.post("/logout", attachAuthUser, authController.logout);
authRoutes.post("/users", attachAuthUser, requireRole("administrateur"), authController.createUser);
authRoutes.get("/users", attachAuthUser, requireRole("administrateur"), authController.listUsers);
authRoutes.patch("/users/:id", attachAuthUser, requireRole("administrateur"), authController.updateUser);
authRoutes.post("/users/:id/reset-password", attachAuthUser, requireRole("administrateur"), authController.resetPassword);
authRoutes.post("/password", attachAuthUser, requireRole("administrateur"), authController.changePassword);
