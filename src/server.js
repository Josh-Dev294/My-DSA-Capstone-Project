import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./http/app.js";
import { config } from "./config.js";

export function startServer({ port = config.port } = {}) {
  const server = createApp();
  server.listen(port, () => {
    console.log(`Event Ticketing server listening on port ${port}.`);
  });
  return server;
}

const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : undefined;
if (invokedFile === currentFile) {
  startServer();
}
