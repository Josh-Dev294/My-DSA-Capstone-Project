import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./http/app.js";
import { config } from "./config.js";
import { openDatabase } from "./db/connection.js";
import { createSqliteRepository } from "./repositories/sqlite.js";
import { startMaintenance } from "./jobs/maintenance.js";
import { createMockPaymentGateway } from "./lib/mockPaymentGateway.js";

export function startServer({
  port = config.port,
  databasePath = process.env.DATABASE_PATH,
  maintenanceIntervalMs = 30_000,
  ticketSecret = process.env.TICKET_SECRET,
  clock
} = {}) {
  if (process.env.NODE_ENV === "production" && !ticketSecret) {
    throw new Error("TICKET_SECRET must be set in production.");
  }
  const database = openDatabase(databasePath);
  const repository = createSqliteRepository(database);
  const paymentGateway = createMockPaymentGateway();
  const server = createApp({ repository, paymentGateway, ticketSecret, clock });
  const maintenanceTimer = startMaintenance({
    repository,
    clock,
    intervalMs: maintenanceIntervalMs
  });
  server.once("close", () => {
    clearInterval(maintenanceTimer);
    database.close();
  });
  server.listen(port, () => {
    console.log(`Event Ticketing server listening on port ${server.address().port}.`);
  });
  return server;
}

const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : undefined;
if (invokedFile === currentFile) {
  startServer();
}
