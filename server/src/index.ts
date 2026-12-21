import { app } from "./app";
import { env } from "./config/env";
import { pool } from "./config/database";

const server = app.listen(env.PORT, () => {
  console.info(`FM_CARE API à l’écoute sur le port ${env.PORT}`);
});

async function shutdown(signal: string) {
  console.info(`${signal} reçu, arrêt de FM_CARE API…`);
  server.close(async (error) => {
    if (error) {
      console.error("Erreur lors de l’arrêt du serveur HTTP :", error);
      process.exitCode = 1;
    }
    try {
      await pool.end();
    } catch (poolError) {
      console.error("Erreur lors de la fermeture du pool PostgreSQL :", poolError);
      process.exitCode = 1;
    }
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
