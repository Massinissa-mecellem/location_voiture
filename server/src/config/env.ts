import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";

const repositoryRoot = path.resolve(__dirname, "../../../");
dotenv.config({ path: path.join(repositoryRoot, ".env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "postgresql://postgres:Fmsoft2026@localhost:5432/Location_voiture"),
  AUTH_SECRET: z.string().min(32, "JtNXVo8j5N4OmwjnpJ2brBnSUvso12kcG/AYR4c5Ptw="),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:5173"),
  UPLOAD_DIR: z.string().default("server/uploads"),
  AGENCY_NAME: z.string().default("FM_CARE"),
  AGENCY_ADDRESS: z.string().default(""),
  AGENCY_LOCATION: z.string().default(""),
  AGENCY_PHONE: z.string().default(""),
  AGENCY_EMAIL: z.string().email().or(z.literal("")).default(""),
  CONTRACT_LATE_HOUR_RATE: z.coerce.number().min(0).default(250),
  CONTRACT_TERMS: z.string().default(
    "Le locataire prend en charge le véhicule dans l’état constaté au départ. Il s’engage à respecter les règles de circulation, à utiliser le véhicule conformément à sa destination et à le restituer à la date convenue. Tout dommage, retard ou manquement sera traité selon les conditions générales de location remises par l’agence.",
  ),
});

const parsedEnv = envSchema.parse(process.env);

export const env = {
  ...parsedEnv,
  UPLOAD_DIR: path.resolve(repositoryRoot, parsedEnv.UPLOAD_DIR),
};
