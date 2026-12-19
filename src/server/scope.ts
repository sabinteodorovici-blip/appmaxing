/**
 * Cui ii apartin datele cererii curente (separarea clientilor).
 *
 * - In site (Next.js): contul din cookie-ul de sesiune sau, pentru API_TOKEN / MCP_TOKEN / parola APP_PASSWORD, adminul.
 *   Fara sesiune valida se arunca eroare: niciun serviciu nu poate citi date fara cont.
 * - In worker si in teste (in afara Next): "sistem" (null) = vede tot, pentru ca proceseaza joburile tuturor.
 * - runAs(uid, fn) forteaza un cont (ex. serverul MCP prin stdio ruleaza ca admin).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { eq, type SQL, type Column } from "drizzle-orm";
import { resolveRequestUser, ADMIN_SENTINEL } from "./auth";

type Store = { uid: string | null };
const als = new AsyncLocalStorage<Store>();
const g = globalThis as unknown as { __amDefaultUid?: string | null; __amAdminUid?: { id: string; at: number } | null };

export class UnauthorizedError extends Error {
  status = 401;
  constructor(msg = "Not signed in") {
    super(msg);
  }
}

export function runAs<T>(uid: string | null, fn: () => T): T {
  return als.run({ uid }, fn);
}

/** Contul folosit in afara unei cereri web (ex. procesul MCP stdio). Implicit sistem. */
export function setDefaultOwner(uid: string | null) {
  g.__amDefaultUid = uid;
}

function inNextServer() {
  return !!process.env.NEXT_RUNTIME;
}

/** Id-ul primului admin (cache 1 minut). */
export async function adminUid(): Promise<string | null> {
  const c = g.__amAdminUid;
  if (c && Date.now() - c.at < 60_000) return c.id;
  const { getDb, schema } = await import("./db/client");
  const { asc } = await import("drizzle-orm");
  const [row] = await getDb()
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.role, "admin"))
    .orderBy(asc(schema.users.createdAt))
    .limit(1);
  g.__amAdminUid = row ? { id: row.id, at: Date.now() } : null;
  return row?.id ?? null;
}

export function forgetAdminCache() {
  g.__amAdminUid = null;
}

/**
 * Contul curent. null = sistem (fara filtrare). In site, fara cont => UnauthorizedError.
 */
export async function currentUid(): Promise<string | null> {
  const s = als.getStore();
  if (s) return s.uid;
  if (!inNextServer()) return g.__amDefaultUid ?? null;
  const { headers } = await import("next/headers");
  const h = await headers();
  const who = await resolveRequestUser(h);
  if (!who) throw new UnauthorizedError();
  if (who === ADMIN_SENTINEL) {
    const id = await adminUid();
    if (!id) throw new UnauthorizedError("No admin account yet. Create the first account on /signup.");
    return id;
  }
  return who;
}

/** Contul curent, obligatoriu (pentru creare). In sistem intoarce null si randul ramane fara proprietar. */
export async function ownerForInsert() {
  return currentUid();
}

/** Conditie WHERE pentru tabelul dat: doar randurile contului curent (nimic in plus pentru sistem). */
export async function ownedBy(col: Column): Promise<SQL | undefined> {
  const uid = await currentUid();
  return uid ? eq(col, uid) : undefined;
}

/** Arunca daca randul nu e al contului curent (folosit dupa citiri dupa id). */
export async function canSee(row: { ownerId: string | null } | null | undefined) {
  if (!row) return false;
  const uid = await currentUid();
  return uid === null || row.ownerId === uid;
}

