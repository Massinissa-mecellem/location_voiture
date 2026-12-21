import { Pool } from "pg";
import { env } from "./env";

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  application_name: "fm-care-api",
});

pool.on("error", (error) => {
  console.error("Erreur inattendue du pool PostgreSQL :", error);
});
