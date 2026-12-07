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
  const userColumns = new Set(
    database.prepare("PRAGMA table_info(users)").all().map((column) => column.name)
  );
  if (!userColumns.has("email")) {
    database.exec("ALTER TABLE users ADD COLUMN email TEXT;");
  }
  if (!userColumns.has("password_hash")) {
    database.exec("ALTER TABLE users ADD COLUMN password_hash TEXT;");
  }
  const bookingColumns = new Set(
    database.prepare("PRAGMA table_info(bookings)").all().map((column) => column.name)
  );
  if (!bookingColumns.has("hold_expires_at")) {
    database.exec("ALTER TABLE bookings ADD COLUMN hold_expires_at TEXT;");
    database.exec(`
      UPDATE bookings
      SET hold_expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+10 minutes')
      WHERE status = 'pending' AND hold_expires_at IS NULL
    `);
  }
  if (!bookingColumns.has("refund_cents")) {
    database.exec("ALTER TABLE bookings ADD COLUMN refund_cents INTEGER NOT NULL DEFAULT 0;");
  }
  if (!bookingColumns.has("checked_in_at")) {
    database.exec("ALTER TABLE bookings ADD COLUMN checked_in_at TEXT;");
  }
  const userSchema = database.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'"
  ).get()?.sql ?? "";
  if (userSchema.includes("'user'") && !userSchema.includes("'staff'")) {
    database.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN;
      ALTER TABLE users RENAME TO users_build6;
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE,
        password_hash TEXT,
        role TEXT NOT NULL DEFAULT 'attendee'
          CHECK (role IN ('organizer', 'attendee', 'staff', 'user')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO users (id, email, password_hash, role, created_at)
      SELECT id, NULL, NULL, role, created_at FROM users_build6;
      DROP TABLE users_build6;
      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }
  return database;
}
