/**
 * Conectare directa cu Instagram, fara Pagina Facebook ("Instagram API with Unified Login").
 * Meta nu mai ofera vechiul Instagram Login (graph.instagram.com) aplicatiilor noi; aici token-ul e un
 * Business Integration System User token, valabil pe graph.facebook.com, deci publicarea, statisticile si
 * comentariile merg prin acelasi cod ca la conturile IG legate de o Pagina. Token-ul nu expira.
 * Conturile IG au nevoie de rolul Instagram Tester in aplicatie (Standard Access, fara App Review).
 */
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { instagramLoginConfigured, metaConfig } from "../config";
import { newId } from "@/lib/utils";
import { currentUid } from "../scope";
import { dropRemovedPage, removedRef } from "../services/settings";
import { syncAccount, type SyncResult } from "./accounts";
import { encrypt } from "./crypto";
import { graphGet, graphGetAll, MetaError } from "./graph";

const { metaAccounts } = schema;

/** Aceeasi adresa pe care o genereaza Meta in "API setup with Unified login" (fara versiune in cale). */
export function instagramLoginUrl(state: string) {
  const c = metaConfig();
  if (!instagramLoginConfigured()) throw new Error("Instagram login is not configured yet (META_APP_ID / META_APP_SECRET / META_IG_LOGIN_CONFIG_ID missing). Ask the admin.");
  const u = new URL(`${c.dialogUrl}/dialog/oauth`);
  u.searchParams.set("client_id", c.appId);
  u.searchParams.set("config_id", c.igLoginConfigId);
  u.searchParams.set("redirect_uri", c.redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("override_default_response_type", "true");
  u.searchParams.set("state", state);
  // Arata mereu ambele variante (Instagram si Facebook), ca sa poti alege alt cont decat cel logat in browser.
  u.searchParams.set("prompt", "login");
  return u.toString();
}

async function exchangeInstagramCode(code: string) {
  const c = metaConfig();
  const r = await graphGet<{ access_token: string }>("oauth/access_token", {
    client_id: c.appId,
    client_secret: c.appSecret,
    redirect_uri: c.redirectUri,
    code,
  });
  return r.access_token;
}

/** Permisiunile acordate si expirarea, din debug_token. Daca Meta nu raspunde, conectarea merge mai departe. */
async function inspectToken(token: string) {
  const c = metaConfig();
  try {
    const { data } = await graphGet<{ data: { scopes?: string[]; expires_at?: number } }>("debug_token", {
      input_token: token,
      access_token: `${c.appId}|${c.appSecret}`,
    });
    return { scopes: data.scopes ?? [], expiresAt: data.expires_at ? data.expires_at * 1000 : null };
  } catch {
    return { scopes: [] as string[], expiresAt: null };
  }
}

/**
 * Salveaza fiecare cont IG permis la login ca un cont separat. Asa, conectarea unui al doilea cont
 * nu inlocuieste si nu strica token-ul primului.
 */
export async function connectInstagramWithCode(code: string, opts: { label?: string | null; workspaceId?: string | null } = {}) {
  const token = await exchangeInstagramCode(code);
  let list: Array<{ id: string; username?: string }>;
  try {
    list = await graphGetAll<{ id: string; username?: string }>("me/assigned_instagram_accounts", { fields: "id,username", limit: 100 }, token);
  } catch (e) {
    if (e instanceof MetaError && e.isPermission) throw new Error(`Instagram did not grant access: ${e.message}. Log in again and allow all permissions.`);
    throw e;
  }
  if (!list.length) {
    throw new Error("No Instagram account was shared. It must be a Business or Creator account and must accept the app's Instagram Tester invite (Instagram > Settings > Website permissions > Apps and websites > Tester invites), then connect again.");
  }
  const { scopes, expiresAt } = await inspectToken(token);
  const db = getDb();
  const ownerId = await currentUid();
  const total: SyncResult = { facebook: 0, instagram: 0, created: 0, linked: 0, lost: 0 };
  const names: string[] = [];
  const pageIds: string[] = [];
  for (const ig of list) {
    const name = ig.username ? `@${ig.username}` : `Instagram ${ig.id}`;
    const [existing] = await db
      .select({ id: metaAccounts.id })
      .from(metaAccounts)
      .where(and(eq(metaAccounts.provider, "instagram"), eq(metaAccounts.fbUserId, ig.id), ownerId ? eq(metaAccounts.ownerId, ownerId) : isNull(metaAccounts.ownerId)))
      .limit(1);
    const id = existing?.id ?? newId("ma");
    const values = { name, userTokenEnc: encrypt(token), tokenExpiresAt: expiresAt, scopes, status: "ok", lastError: null, updatedAt: Date.now() };
    if (existing) {
      await db.update(metaAccounts).set({ ...values, ...(opts.label ? { label: opts.label } : {}) }).where(eq(metaAccounts.id, id));
    } else {
      await db.insert(metaAccounts).values({ id, ownerId, provider: "instagram", fbUserId: ig.id, ...values, label: opts.label ?? null });
    }
    await dropRemovedPage(ownerId, removedRef("instagram", ig.id));
    const r = await syncAccount(id, { workspaceId: opts.workspaceId ?? null });
    for (const k of Object.keys(total) as Array<keyof SyncResult>) total[k] += r[k];
    pageIds.push(...r.pageIds);
    names.push(name);
  }
  return { names, sync: { ...total, pageIds } };
}
