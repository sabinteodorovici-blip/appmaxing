import path from "node:path";
import postgres from "postgres";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { config } from "../config";

/**
 * Baza de date e Postgres peste tot:
 * - productie: Supabase (DATABASE_URL = conexiunea prin pooler, vezi docs/DEPLOY.md)
 * - local: Postgres instalat cu Homebrew (scripts/setup-mac.sh) sau direct baza din Supabase
 * - teste: PGlite (Postgres compilat in WebAssembly, in memorie), cu DATABASE_URL=pglite://memory
 */
export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

const g = globalThis as unknown as { __appmaxingDb?: DB; __appmaxingDbClose?: () => Promise<void> };

export function databaseUrl() {
  return process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "postgres://localhost:5432/appmaxing";
}

/** Pentru migrari: conexiune directa sau session pooler (portul 5432), nu transaction pooler. */
export function directDatabaseUrl() {
  return process.env.DIRECT_DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING ?? databaseUrl();
}

function isLocalHost(url: string) {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "";
  } catch {
    return true;
  }
}

function open(url: string, opts: { max?: number } = {}): { db: DB; close: () => Promise<void> } {
  if (url.startsWith("pglite:")) {
    // PGlite e doar pentru teste: incarcat la cerere, nu ajunge in bundle-ul de productie.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PGlite } = require("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { drizzle } = require("drizzle-orm/pglite") as typeof import("drizzle-orm/pglite");
    const target = url.replace(/^pglite:(\/\/)?/, "");
    const client = target === "memory" || target === "" ? new PGlite() : new PGlite(path.resolve(config.root, target));
    return { db: drizzle(client, { schema }) as unknown as DB, close: () => client.close() };
  }
  const sslDisabled = /sslmode=disable/.test(url);
  const client = postgres(url, {
    // Pe Vercel fiecare instanta tine o singura conexiune; pooler-ul Supabase le imparte.
    max: opts.max ?? (process.env.VERCEL ? 1 : Number(process.env.DB_POOL_SIZE ?? 5)),
    // Transaction pooler-ul (portul 6543) nu suporta prepared statements.
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: isLocalHost(url) || sslDisabled ? false : "require",
    onnotice: () => {},
  });
  return { db: drizzlePg(client, { schema }) as unknown as DB, close: () => client.end({ timeout: 5 }) };
}

/**
 * Conexiunea folosita de site. DB_RUNTIME=direct foloseste DIRECT_DATABASE_URL (session pooler, portul 5432)
 * in loc de transaction pooler (6543), daca acela da erori.
 */
export function runtimeDatabaseUrl() {
  return process.env.DB_RUNTIME === "direct" ? directDatabaseUrl() : databaseUrl();
}

export function getDb(): DB {
  if (!g.__appmaxingDb) {
    const { db, close } = open(runtimeDatabaseUrl());
    g.__appmaxingDb = db;
    g.__appmaxingDbClose = close;
  }
  return g.__appmaxingDb;
}

export async function closeDb() {
  await g.__appmaxingDbClose?.();
  g.__appmaxingDb = undefined;
  g.__appmaxingDbClose = undefined;
}

export const migrationsFolder = path.join(config.root, "src/server/db/migrations");

/** Aplica migrarile pe baza curenta (PGlite in teste) sau pe conexiunea directa. */
export async function runMigrations() {
  const url = databaseUrl();
  if (url.startsWith("pglite:")) {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(getDb() as any, { migrationsFolder });
    return;
  }
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const { db, close } = open(directDatabaseUrl(), { max: 1 });
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder });
  } finally {
    await close();
  }
}

/** Porneste programarea alertelor in baza de productie (doar Supabase are pg_cron). */
export async function installAlertsCron(appUrl: string) {
  const { scheduleAlerts } = await import("./cron");
  const { db, close } = open(directDatabaseUrl(), { max: 1 });
  try {
    await scheduleAlerts(db, appUrl);
  } finally {
    await close();
  }
}

export { schema };
