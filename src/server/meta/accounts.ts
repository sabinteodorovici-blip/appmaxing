import crypto from "node:crypto";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { metaConfig, metaConfigured } from "../config";
import { newId } from "@/lib/utils";
import { decrypt, encrypt } from "./crypto";
import { graphGet, graphGetAll, MetaError } from "./graph";
import { currentUid, ownedBy } from "../scope";
import { getRemovedPages, removedRef } from "../services/settings";

const { metaAccounts, pages } = schema;
export type MetaAccount = typeof metaAccounts.$inferSelect;

// pages_manage_engagement scos: in v26 trage dupa el pages_read_user_content (invalid) si login-ul Meta crapa cu "Sorry, something went wrong".
/** Permisiunile cerute la login. Toate trebuie adaugate si in app-ul Meta (Use cases). */
export const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  // Fara ea Meta refuza orice statistica (views pe Reels, reach pe Pagina): "(#200) read_insights permission missing".
  "read_insights",
  "business_management",
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
];

/** Permisiunile din configuratia Unified Login (login direct cu Instagram, fara Pagina Facebook). */
export const IG_LOGIN_SCOPES = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_comments",
  "instagram_manage_insights",
  "instagram_manage_messages",
];

// ---------- OAuth ----------

export function newOAuthState() {
  return crypto.randomBytes(16).toString("hex");
}

export function loginUrl(state: string) {
  const c = metaConfig();
  if (!metaConfigured()) throw new Error("Facebook login is not configured yet (META_APP_ID / META_APP_SECRET missing). Ask the admin.");
  const u = new URL(`${c.dialogUrl}/${c.version}/dialog/oauth`);
  u.searchParams.set("client_id", c.appId);
  u.searchParams.set("redirect_uri", c.redirectUri);
  u.searchParams.set("state", state);
  u.searchParams.set("response_type", "code");
  if (c.loginConfigId) {
    // Facebook Login for Business: permisiunile vin din configuratia din app.
    u.searchParams.set("config_id", c.loginConfigId);
  } else {
    u.searchParams.set("scope", META_SCOPES.join(","));
    u.searchParams.set("auth_type", "rerequest");
  }
  return u.toString();
}

type TokenRes = { access_token: string; token_type?: string; expires_in?: number };

/** code -> token scurt -> token lung (~60 zile). Token-urile de Pagina obtinute din el nu expira. */
export async function exchangeCode(code: string) {
  const c = metaConfig();
  const short = await graphGet<TokenRes>("oauth/access_token", {
    client_id: c.appId,
    client_secret: c.appSecret,
    redirect_uri: c.redirectUri,
    code,
  });
  return exchangeLongLived(short.access_token);
}

export async function exchangeLongLived(token: string) {
  const c = metaConfig();
  const long = await graphGet<TokenRes>("oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: c.appId,
    client_secret: c.appSecret,
    fb_exchange_token: token,
  });
  return { token: long.access_token, expiresAt: long.expires_in ? Date.now() + long.expires_in * 1000 : null };
}

/** Salveaza contul (sau il actualizeaza daca exista deja) si sincronizeaza Paginile. */
export async function connectWithToken(
  userToken: string,
  opts: { label?: string | null; expiresAt?: number | null; exchange?: boolean; workspaceId?: string | null } = {},
) {
  let token = userToken.trim();
  let expiresAt = opts.expiresAt ?? null;
  if (opts.exchange && metaConfigured()) {
    const l = await exchangeLongLived(token);
    token = l.token;
    expiresAt = l.expiresAt;
  }
  const me = await graphGet<{ id: string; name: string }>("me", { fields: "id,name" }, token);
  const scopes = await graphGetAll<{ permission: string; status: string }>("me/permissions", {}, token)
    .then((r) => r.filter((p) => p.status === "granted").map((p) => p.permission))
    .catch(() => [] as string[]);
  const db = getDb();
  const ownerId = await currentUid();
  const [existing] = await db
    .select()
    .from(metaAccounts)
    .where(and(eq(metaAccounts.fbUserId, me.id), ownerId ? eq(metaAccounts.ownerId, ownerId) : isNull(metaAccounts.ownerId)))
    .limit(1);
  const id = existing?.id ?? newId("ma");
  const values = {
    fbUserId: me.id,
    name: me.name,
    userTokenEnc: encrypt(token),
    tokenExpiresAt: expiresAt,
    scopes,
    status: "ok",
    lastError: null,
    updatedAt: Date.now(),
  };
  if (existing) {
    await db
      .update(metaAccounts)
      .set({ ...values, ...(opts.label ? { label: opts.label } : {}) })
      .where(eq(metaAccounts.id, id));
  } else {
    await db.insert(metaAccounts).values({ id, ownerId, ...values, label: opts.label ?? null });
  }
  const sync = await syncAccount(id, { workspaceId: opts.workspaceId ?? null });
  return { account: (await getAccount(id))!, sync };
}

// ---------- Conturi ----------

export async function listAccounts() {
  const db = getDb();
  const rows = await db.select().from(metaAccounts).where(await ownedBy(metaAccounts.ownerId)).orderBy(asc(metaAccounts.createdAt));
  const counts = await db
    .select({ id: pages.metaAccountId, platform: pages.platform, n: sql<number>`count(*)` })
    .from(pages)
    .where(await ownedBy(pages.ownerId))
    .groupBy(pages.metaAccountId, pages.platform);
  return rows.map((a) => ({
    ...publicAccount(a),
    facebookPages: Number(counts.find((c) => c.id === a.id && c.platform === "facebook")?.n ?? 0),
    instagramAccounts: Number(counts.find((c) => c.id === a.id && c.platform === "instagram")?.n ?? 0),
  }));
}

export function publicAccount(a: MetaAccount) {
  const { userTokenEnc: _hidden, ...rest } = a;
  void _hidden;
  return {
    ...rest,
    missingScopes: (a.provider === "instagram" ? IG_LOGIN_SCOPES : META_SCOPES).filter((s) => !a.scopes.includes(s)),
    expiresSoon: !!a.tokenExpiresAt && a.tokenExpiresAt - Date.now() < 7 * 86400_000,
  };
}

export async function getAccount(id: string) {
  const [row] = await getDb()
    .select()
    .from(metaAccounts)
    .where(and(eq(metaAccounts.id, id), await ownedBy(metaAccounts.ownerId)))
    .limit(1);
  return row ?? null;
}

export async function updateAccount(id: string, patch: { label?: string | null }) {
  if (!(await getAccount(id))) return null;
  await getDb().update(metaAccounts).set({ label: patch.label ?? null, updatedAt: Date.now() }).where(eq(metaAccounts.id, id));
  return getAccount(id);
}

/** Deconecteaza contul: Paginile raman (cu istoricul lor), dar fara token. */
export async function deleteAccount(id: string) {
  const db = getDb();
  if (!(await getAccount(id))) return;
  await db.update(pages).set({ accessTokenEnc: null, tokenStatus: "none", metaAccountId: null }).where(eq(pages.metaAccountId, id));
  await db.delete(metaAccounts).where(eq(metaAccounts.id, id));
}

async function markAccount(id: string, status: "ok" | "invalid", lastError: string | null) {
  await getDb().update(metaAccounts).set({ status, lastError, updatedAt: Date.now() }).where(eq(metaAccounts.id, id));
}

// ---------- Sincronizare Pagini ----------

type FbPage = {
  id: string;
  name: string;
  access_token?: string;
  tasks?: string[];
  picture?: { data?: { url?: string } };
  instagram_business_account?: { id: string; username?: string; name?: string; profile_picture_url?: string };
};

export type SyncResult = { facebook: number; instagram: number; created: number; linked: number; lost: number };
/** Conturile proaspat conectate, ca pagina de dupa login sa intrebe ce fel de conturi sunt. */
export type FreshPages = { pageIds: string[] };

/**
 * Aduce toate Paginile la care contul are acces (inclusiv cele din Business Manager) si conturile IG legate.
 * Potrivire: dupa id-ul Meta; altfel dupa nume cu o Pagina adaugata manual; altfel se creeaza una noua.
 */
export async function syncAccount(accountId: string, opts: { workspaceId?: string | null } = {}): Promise<SyncResult & FreshPages> {
  const acc = await getAccount(accountId);
  if (!acc) throw new Error("Account not found");
  if (acc.provider === "instagram") return syncInstagramAccount(acc, opts);
  const token = decrypt(acc.userTokenEnc);
  let list: FbPage[];
  try {
    list = await graphGetAll<FbPage>(
      "me/accounts",
      {
        fields: "id,name,access_token,tasks,picture{url},instagram_business_account{id,username,name,profile_picture_url}",
        limit: 100,
      },
      token,
    );
  } catch (e) {
    if (e instanceof MetaError && e.isAuth) {
      await markAccount(accountId, "invalid", e.message);
      throw new Error(`The login for ${acc.name} is no longer valid. Reconnect the account. (${e.message})`);
    }
    throw e;
  }

  const res: SyncResult & FreshPages = { facebook: 0, instagram: 0, created: 0, linked: 0, lost: 0, pageIds: [] };
  const seen = new Set<string>();
  const removed = new Set(await getRemovedPages(acc.ownerId));
  const now = Date.now();
  const db = getDb();

  for (const fp of list) {
    const canPost = !fp.tasks || fp.tasks.includes("CREATE_CONTENT") || fp.tasks.includes("MANAGE");
    const fbRow = removed.has(removedRef("facebook", fp.id)) ? null : await upsertConnectedPage(res, {
      platform: "facebook",
      externalId: fp.id,
      name: fp.name,
      handle: null,
      avatarUrl: fp.picture?.data?.url ?? null,
      tokenEnc: fp.access_token ? encrypt(fp.access_token) : null,
      tokenStatus: fp.access_token && canPost ? "ok" : "no_permission",
      accountId,
      ownerId: acc.ownerId,
      workspaceId: opts.workspaceId ?? null,
      linkedPageId: null,
      now,
    });
    if (fbRow) {
      seen.add(fbRow.id);
      res.facebook++;
    }

    const ig = fp.instagram_business_account;
    if (ig && !removed.has(removedRef("instagram", ig.id))) {
      const igRow = await upsertConnectedPage(res, {
        platform: "instagram",
        externalId: ig.id,
        name: ig.username ? `@${ig.username}` : (ig.name ?? `${fp.name} (IG)`),
        handle: ig.username ? `@${ig.username}` : null,
        avatarUrl: ig.profile_picture_url ?? null,
        // IG prin Facebook Login foloseste token-ul Paginii FB legate.
        tokenEnc: fp.access_token ? encrypt(fp.access_token) : null,
        tokenStatus: fp.access_token && canPost ? "ok" : "no_permission",
        accountId,
        ownerId: acc.ownerId,
        workspaceId: opts.workspaceId ?? null,
        linkedPageId: fbRow?.id ?? null,
        now,
      });
      seen.add(igRow.id);
      res.instagram++;
    }
  }

  // Paginile acestui cont care nu mai apar: accesul a fost retras.
  for (const p of await db.select().from(pages).where(eq(pages.metaAccountId, accountId))) {
    if (!seen.has(p.id) && p.tokenStatus !== "missing") {
      await db.update(pages).set({ tokenStatus: "missing", accessTokenEnc: null }).where(eq(pages.id, p.id));
      res.lost++;
    }
  }

  await db.update(metaAccounts).set({ lastSyncAt: now, status: "ok", lastError: null }).where(eq(metaAccounts.id, accountId));
  return res;
}

/** Contul IG conectat direct: un singur profil, cu token-ul lui (fara Pagina Facebook). */
async function syncInstagramAccount(acc: MetaAccount, opts: { workspaceId?: string | null }): Promise<SyncResult & FreshPages> {
  const res: SyncResult & FreshPages = { facebook: 0, instagram: 0, created: 0, linked: 0, lost: 0, pageIds: [] };
  const db = getDb();
  const token = decrypt(acc.userTokenEnc);
  const now = Date.now();
  let ig: { id: string; username?: string; name?: string; profile_picture_url?: string };
  try {
    ig = await graphGet(acc.fbUserId, { fields: "id,username,name,profile_picture_url" }, token);
  } catch (e) {
    if (e instanceof MetaError && e.isAuth) {
      await markAccount(acc.id, "invalid", e.message);
      throw new Error(`The login for ${acc.name} is no longer valid. Reconnect the account. (${e.message})`);
    }
    throw e;
  }
  const handle = ig.username ? `@${ig.username}` : null;
  if (!(await getRemovedPages(acc.ownerId)).includes(removedRef("instagram", acc.fbUserId))) {
    const row = await upsertConnectedPage(res, {
      platform: "instagram",
      externalId: acc.fbUserId,
      name: handle ?? ig.name ?? acc.name,
      handle,
      avatarUrl: ig.profile_picture_url ?? null,
      tokenEnc: encrypt(token),
      // Fara lista de permisiuni (Meta nu a raspuns) nu presupunem ca lipsesc; publicarea spune exact ce nu merge.
      tokenStatus: !acc.scopes.length || acc.scopes.includes("instagram_content_publish") ? "ok" : "no_permission",
      accountId: acc.id,
      ownerId: acc.ownerId,
      workspaceId: opts.workspaceId ?? null,
      linkedPageId: null,
      now,
    });
    res.instagram++;
    res.pageIds = [row.id];
  }
  await db
    .update(metaAccounts)
    .set({ name: handle ?? acc.name, lastSyncAt: now, status: "ok", lastError: null })
    .where(eq(metaAccounts.id, acc.id));
  return res;
}

async function upsertConnectedPage(
  res: SyncResult & FreshPages,
  d: {
    platform: "facebook" | "instagram";
    externalId: string;
    name: string;
    handle: string | null;
    avatarUrl: string | null;
    tokenEnc: string | null;
    tokenStatus: string;
    accountId: string;
    ownerId: string | null;
    workspaceId: string | null;
    linkedPageId: string | null;
    now: number;
  },
) {
  const db = getDb();
  const own = d.ownerId ? eq(pages.ownerId, d.ownerId) : isNull(pages.ownerId);
  let [row] = await db
    .select()
    .from(pages)
    .where(and(eq(pages.platform, d.platform), eq(pages.externalId, d.externalId), own))
    .limit(1);
  if (!row) {
    // Pagina adaugata manual inainte, cu acelasi nume (sau handle pentru IG).
    const manual = (await db.select().from(pages).where(and(eq(pages.platform, d.platform), isNull(pages.externalId), own))).find((p) => {
        const n = p.name.trim().toLowerCase();
        const h = (p.handle ?? "").trim().toLowerCase().replace(/^@/, "");
        const target = d.name.toLowerCase().replace(/^@/, "");
        return n === target || n.replace(/^@/, "") === target || (h && h === (d.handle ?? "").toLowerCase().replace(/^@/, ""));
      });
    if (manual) {
      row = manual;
      res.linked++;
    }
  }
  // Numele si handle-ul vin mereu din Meta: o Pagina redenumita acolo trebuie sa apara cu numele nou si aici.
  const identity = { name: d.name, ...(d.handle ? { handle: d.handle } : {}) };
  const patch = {
    externalId: d.externalId,
    metaAccountId: d.accountId,
    accessTokenEnc: d.tokenEnc,
    avatarUrl: d.avatarUrl,
    tokenStatus: d.tokenStatus,
    linkedPageId: d.linkedPageId,
  };
  if (row) {
    // Daca aceeasi Pagina e accesibila din doua conturi, pastram contul care a conectat-o primul,
    // cu exceptia cazului in care token-ul acela nu mai e bun.
    if (row.metaAccountId && row.metaAccountId !== d.accountId && row.tokenStatus === "ok") {
      await db.update(pages).set(identity).where(eq(pages.id, row.id));
      return { ...row, ...identity };
    }
    await db
      .update(pages)
      .set({
        ...patch,
        ...identity,
        connectedAt: row.connectedAt ?? d.now,
        workspaceId: row.workspaceId ?? d.workspaceId,
      })
      .where(eq(pages.id, row.id));
    return { ...row, ...patch, ...identity };
  }
  const id = newId("pg");
  await db.insert(pages).values({
      id,
      ownerId: d.ownerId,
      workspaceId: d.workspaceId,
      name: d.name,
      platform: d.platform,
      handle: d.handle,
      variantSalt: crypto.randomUUID().slice(0, 8),
      connectedAt: d.now,
      ...patch,
    });
  res.created++;
  res.pageIds.push(id);
  const [created] = await db.select().from(pages).where(eq(pages.id, id)).limit(1);
  return created;
}

/**
 * Aduce numele de acum (si @username-ul pe Instagram) al fiecarei Pagini conectate, ca o redenumire facuta
 * pe Facebook sa apara singura, fara Sync. Chemata de cron la 10 minute. O Pagina care nu raspunde ramane cum e.
 */
export async function refreshPageNames() {
  const db = getDb();
  const rows = await db
    .select()
    .from(pages)
    .where(and(inArray(pages.platform, ["facebook", "instagram"]), eq(pages.tokenStatus, "ok"), isNotNull(pages.externalId), isNotNull(pages.accessTokenEnc)));
  const renamed: Array<{ pageId: string; from: string; to: string }> = [];
  await Promise.all(
    rows.map(async (p) => {
      try {
        const ig = p.platform === "instagram";
        const live = await graphGet<{ name?: string; username?: string }>(p.externalId!, { fields: ig ? "username" : "name" }, decrypt(p.accessTokenEnc!), AbortSignal.timeout(15_000));
        const name = ig ? live.username && `@${live.username}` : live.name;
        if (!name || (name === p.name && (!ig || name === p.handle))) return;
        await db.update(pages).set({ name, ...(ig ? { handle: name } : {}) }).where(eq(pages.id, p.id));
        renamed.push({ pageId: p.id, from: p.name, to: name });
      } catch (e) {
        console.error(`[page-names] ${p.name}:`, (e as Error).message);
      }
    }),
  );
  return renamed;
}

// ---------- Verificare token ----------

/** Verifica token-ul contului cu debug_token (cu app token) si testeaza fiecare Pagina. */
export async function checkAccount(accountId: string) {
  const acc = await getAccount(accountId);
  if (!acc) throw new Error("Account not found");
  const c = metaConfig();
  const token = decrypt(acc.userTokenEnc);
  try {
    if (metaConfigured()) {
      const dbg = await graphGet<{ data: { is_valid: boolean; expires_at?: number; data_access_expires_at?: number; scopes?: string[]; error?: { message?: string } } }>(
        "debug_token",
        { input_token: token, access_token: `${c.appId}|${c.appSecret}` },
      );
      const d = dbg.data;
      await getDb()
        .update(metaAccounts)
        .set({
          status: d.is_valid ? "ok" : "invalid",
          lastError: d.is_valid ? null : (d.error?.message ?? "Token invalid"),
          tokenExpiresAt: d.expires_at ? d.expires_at * 1000 : null,
          scopes: d.scopes ?? acc.scopes,
          updatedAt: Date.now(),
        })
        .where(eq(metaAccounts.id, accountId));
      if (!d.is_valid) return { ok: false, message: d.error?.message ?? "Invalid login. Reconnect the account." };
    } else {
      await graphGet("me", { fields: "id" }, token);
      await markAccount(accountId, "ok", null);
    }
    const sync = await syncAccount(accountId);
    return { ok: true, message: `Connection OK. ${sync.facebook} Facebook Pages, ${sync.instagram} Instagram accounts.` };
  } catch (e) {
    if (e instanceof MetaError && e.isAuth) {
      await markAccount(accountId, "invalid", e.message);
      return { ok: false, message: e.message };
    }
    throw e;
  }
}

/** Token-ul Paginii, decriptat. Folosit doar pe server. */
export function pageToken(page: { accessTokenEnc: string | null }) {
  if (!page.accessTokenEnc) throw new Error("This Page is not connected to Meta. Connect the account first.");
  return decrypt(page.accessTokenEnc);
}

export async function markPageToken(pageId: string, status: "ok" | "invalid" | "no_permission") {
  await getDb().update(pages).set({ tokenStatus: status }).where(eq(pages.id, pageId));
}
