import cors from "cors";
import express from "express";
import helmet from "helmet";
import { pool } from "./config/database";
import { env } from "./config/env";
import { errorHandler } from "./middleware/error-handler";
import { notFoundHandler } from "./middleware/not-found";
import { clientRoutes } from "./modules/clients/client.routes";
import { contractRoutes } from "./modules/contrats/contract.routes";
import { planningRoutes } from "./modules/planning/planning.routes";
import { reservationRoutes } from "./modules/reservations/reservation.routes";
import { tresorerieRoutes } from "./modules/tresorerie/tresorerie.routes";
import { vehicleRoutes } from "./modules/vehicules/vehicule.routes";
import { authRoutes } from "./modules/auth/auth.routes";
import { attachAuthUser, requireAuth, requireRole } from "./modules/auth/auth.middleware";
import { activityRoutes } from "./modules/journal/activity.routes";
import { agenceRoutes } from "./modules/agence/agence.routes";

export const app = express();

app.disable("x-powered-by");
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
}));
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", express.static(env.UPLOAD_DIR, { fallthrough: false }));

app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok", database: "connected" });
});
app.use("/api/auth", authRoutes);
app.use("/api/agence", attachAuthUser, requireAuth, agenceRoutes);
app.use("/api/clients", attachAuthUser, requireAuth, clientRoutes);
app.use("/api/contrats", attachAuthUser, requireAuth, contractRoutes);
app.use("/api/vehicules", attachAuthUser, requireAuth, vehicleRoutes);
app.use("/api/reservations", attachAuthUser, requireAuth, reservationRoutes);
app.use("/api/planning", attachAuthUser, requireAuth, planningRoutes);
app.use("/api/tresorerie", attachAuthUser, requireAuth, tresorerieRoutes);
app.use("/api/journal", attachAuthUser, requireAuth, requireRole("administrateur"), activityRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
