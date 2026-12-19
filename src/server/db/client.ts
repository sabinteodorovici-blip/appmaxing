import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "node:path";
import * as schema from "./schema";
import { config, ensureDirs } from "../config";

type DB = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

const g = globalThis as unknown as { __appmaxingDb?: DB };

function open(): DB {
  ensureDirs();
  const sqlite = new Database(config.dbFile);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema }) as DB;
  migrate(db, { migrationsFolder: path.join(config.root, "src/server/db/migrations") });
  return db;
}

export function getDb(): DB {
  if (!g.__appmaxingDb) g.__appmaxingDb = open();
  return g.__appmaxingDb;
}

export { schema };
