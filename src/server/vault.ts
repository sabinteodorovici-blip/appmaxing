/**
 * Pagini ascunse: vizibile doar pentru admin, dupa ce introduce parola secundara.
 * Parola nu sta in cod: se citeste din ADMIN_VAULT_PASSWORD (Vercel > Environment Variables).
 * Deblocarea tine 12 ore (cookie semnat, legat de contul adminului).
 * In afara site-ului (worker, MCP) paginile ascunse se vad si se publica normal.
 */
import { eq, type Column, type SQL } from "drizzle-orm";
import { readCookie, safeEqual, signValue } from "./auth";
import { currentUid } from "./scope";

export const VAULT_COOKIE = "am_vault";
export const VAULT_HOURS = 12;

export function vaultConfigured() {
  return (process.env.ADMIN_VAULT_PASSWORD ?? "").length > 0;
}

export function checkVaultPassword(input: string) {
  const pw = process.env.ADMIN_VAULT_PASSWORD ?? "";
  return !!pw && safeEqual(input, pw);
}

export async function createVaultValue(uid: string) {
  const exp = Date.now() + VAULT_HOURS * 3600_000;
  return `${uid}.${exp}.${await signValue(`vault:${uid}:${exp}`)}`;
}

async function verifyVaultValue(value: string | null, uid: string) {
  if (!value) return false;
  const [vu, expStr, sig] = value.split(".");
  const exp = Number(expStr);
  if (vu !== uid || !exp || exp < Date.now() || !sig) return false;
  return safeEqual(sig, await signValue(`vault:${uid}:${exp}`));
}

async function isAdmin(uid: string) {
  const { getDb, schema } = await import("./db/client");
  const [u] = await getDb().select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, uid)).limit(1);
  return u?.role === "admin";
}

/** Paginile ascunse se vad in cererea curenta? */
export async function vaultUnlocked(): Promise<boolean> {
  if (!process.env.NEXT_RUNTIME) return true; // worker, MCP stdio, teste
  let uid: string | null;
  try {
    uid = await currentUid();
  } catch {
    return false;
  }
  if (!uid) return true;
  const { headers } = await import("next/headers");
  const h = await headers();
  if (!(await verifyVaultValue(readCookie(h.get("cookie") ?? "", VAULT_COOKIE), uid))) return false;
  return isAdmin(uid);
}

/** Conditie WHERE care scoate paginile ascunse cand seiful e incuiat. */
export async function hiddenFilter(col: Column): Promise<SQL | undefined> {
  return (await vaultUnlocked()) ? undefined : eq(col, false);
}
