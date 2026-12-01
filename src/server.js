import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./http/app.js";
import { config } from "./config.js";
import { openDatabase } from "./db/connection.js";
import { createSqliteRepository } from "./repositories/sqlite.js";

export function startServer({
  port = config.port,
  databasePath = process.env.DATABASE_PATH
} = {}) {
  const database = openDatabase(databasePath);
  const repository = createSqliteRepository(database);
  const server = createApp({ repository });
  server.once("close", () => database.close());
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
