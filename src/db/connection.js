import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const SCHEMA_PATH = fileURLToPath(new URL("./schema.sql", import.meta.url));

export function openDatabase(
  databasePath = process.env.DATABASE_PATH ?? path.resolve("data/ticketing.db")
) {
  if (databasePath !== ":memory:") {
    const resolvedPath = path.resolve(databasePath);
    mkdirSync(path.dirname(resolvedPath), { recursive: true });
    databasePath = resolvedPath;
  }

  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA foreign_keys = ON;");
  database.exec(readFileSync(SCHEMA_PATH, "utf8"));
  return database;
}
