import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import { isValidTimezone } from "@/lib/timezone";
import { currentUid, ownedBy } from "../scope";
import { hiddenFilter, vaultUnlocked } from "../vault";
import { addRemovedPages, clearRemovedPages, getRemovedPages, removedRef } from "./settings";

const { pages } = schema;
export type Page = typeof pages.$inferSelect;

export const pageInput = z.object({
  name: z.string().min(1).max(120),
  platform: z.enum(["facebook", "instagram", "youtube", "tiktok"]).default("facebook"),
  handle: z.string().max(120).nullish(),
  defaultTemplateId: z.string().nullish(),
  hookPool: z.array(z.string().max(200)).max(100).default([]),
  allowMirror: z.boolean().default(false),
  active: z.boolean().default(true),
  postsPerDay: z.number().int().min(1).max(50).default(3),
  minGapMinutes: z.number().int().min(5).max(1440).default(150),
  activeFrom: z.number().int().min(0).max(1439).default(480),
  activeTo: z.number().int().min(1).max(1440).default(1320),
  timezone: z.string().refine(isValidTimezone, "invalid timezone").default("Europe/Bucharest"),
  hashtags: z.array(z.string().max(80)).max(30).default([]),
  workspaceId: z.string().nullish(),
  bio: z.string().max(500).nullish(),
  bioLink: z.string().max(500).nullish(),
  profileUrl: z.string().max(500).nullish(),
  storyLink: z.string().max(500).nullish(),
  repurpose: z.boolean().default(false),
  autopilot: z.boolean().default(false),
  hidden: z.boolean().default(false),
});

/** Pagina fara token, pentru UI si API. Token-ul nu iese niciodata din server. */
export function publicPage(p: Page) {
  // Marcajul AI Influencer exista doar pentru admin: pe conturile celorlalti campurile nici nu apar.
  const { accessTokenEnc, shopifyTokenEnc, aiInfluencer, aiSettings: _settings, ...rest } = p;
  void _settings;
  return { ...rest, ...(aiInfluencer ? { aiInfluencer: true as const } : {}), connected: !!accessTokenEnc && !!p.externalId && p.tokenStatus === "ok", shopifyConnected: !!shopifyTokenEnc && !!p.shopifyDomain };
}
export type PublicPage = ReturnType<typeof publicPage>;

export async function listPages(onlyActive = false, workspaceId?: string | null) {
  const rows = await getDb()
    .select()
    .from(pages)
    .where(and(await ownedBy(pages.ownerId), await hiddenFilter(pages.hidden), workspaceId ? eq(pages.workspaceId, workspaceId) : undefined))
    .orderBy(asc(pages.createdAt));
  return onlyActive ? rows.filter((p) => p.active) : rows;
}

export async function getPage(id: string) {
  const [row] = await getDb()
    .select()
    .from(pages)
    .where(and(eq(pages.id, id), await ownedBy(pages.ownerId), await hiddenFilter(pages.hidden)))
    .limit(1);
  return row ?? null;
}

async function checkWorkspace(workspaceId: string | null | undefined) {
  if (!workspaceId) return;
  const [w] = await getDb()
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(and(eq(schema.workspaces.id, workspaceId), await ownedBy(schema.workspaces.ownerId)))
    .limit(1);
  if (!w) throw new Error("Workspace not found");
}

export async function createPage(input: z.input<typeof pageInput>) {
  const data = pageInput.parse(input);
  await checkWorkspace(data.workspaceId);
  if (data.hidden && !(await vaultUnlocked())) throw Object.assign(new Error("Unlock hidden pages first"), { status: 403 });
  const id = newId("pg");
  await getDb()
    .insert(pages)
    .values({ id, ...data, ownerId: await currentUid(), variantSalt: crypto.randomUUID().slice(0, 8), warmupFrom: data.autopilot ? Date.now() : null });
  return (await getPage(id))!;
}

/** Pagina a publicat deja ceva? (o Pagina fara istoric e "noua" si se incalzeste) */
async function hasPublished(pageId: string) {
  const [r] = await getDb()
    .select({ id: schema.postTargets.id })
    .from(schema.postTargets)
    .where(and(eq(schema.postTargets.pageId, pageId), eq(schema.postTargets.status, "published")))
    .limit(1);
  return !!r;
}

/**
 * warmup: true = (re)porneste incalzirea de azi, false = sare peste incalzire,
 * numar N (1-6) = azi e ziua N a incalzirii (pentru Pagini care au postat deja cateva zile).
 * Fara warmup: la pornirea autopilotului pe o Pagina noua (fara postari publicate) incalzirea porneste singura.
 */
export async function updatePage(id: string, input: Partial<z.input<typeof pageInput>> & { regenerateSalt?: boolean; warmup?: boolean | number }) {
  const { regenerateSalt, warmup, ...rest } = input;
  // partial() din zod pune valorile implicite si pentru campurile lipsa: pastram doar ce s-a trimis.
  const parsed = pageInput.partial().parse(rest);
  const data = Object.fromEntries(Object.entries(parsed).filter(([k]) => k in rest)) as typeof parsed;
  const before = await getPage(id);
  if (!before) return null;
  if (data.autopilot && !before.autopilot && before.aiInfluencer) throw new Error("This is an AI Influencer account. It uses its own autopilot.");
  await checkWorkspace(data.workspaceId);
  if (data.hidden !== undefined && !(await vaultUnlocked())) throw Object.assign(new Error("Unlock hidden pages first"), { status: 403 });
  const patch: Partial<Page> = { ...data };
  if (regenerateSalt) patch.variantSalt = crypto.randomUUID().slice(0, 8);
  if (warmup === true) patch.warmupFrom = Date.now();
  else if (typeof warmup === "number" && warmup >= 1) patch.warmupFrom = Date.now() - (Math.floor(warmup) - 1) * 86_400_000;
  else if (warmup === false) patch.warmupFrom = null;
  else if (data.autopilot && !before.autopilot && before.warmupFrom == null && !(await hasPublished(id))) patch.warmupFrom = Date.now();
  if (Object.keys(patch).length) await getDb().update(pages).set(patch).where(eq(pages.id, id));
  return getPage(id);
}

/**
 * Sterge Pagina. Daca era conectata la Meta, o tinem minte ca eliminata,
 * ca sincronizarea urmatoare sa nu o readauge.
 */
export async function deletePage(id: string) {
  return (await deletePages([id])) > 0;
}

export async function deletePages(ids: string[]) {
  let n = 0;
  for (const id of ids) {
    const p = await getPage(id);
    if (!p) continue;
    if (p.externalId) await addRemovedPages(p.ownerId, [removedRef(p.platform, p.externalId)]);
    await getDb().delete(pages).where(eq(pages.id, p.id));
    n++;
  }
  return n;
}

/** Cate Pagini conectate a eliminat contul curent (pot fi aduse inapoi). */
export async function countRemovedPages() {
  return (await getRemovedPages(await currentUid())).length;
}

/** Permite din nou Paginile eliminate; revin la urmatorul Refresh al contului Meta. */
export async function restoreRemovedPages() {
  await clearRemovedPages(await currentUid());
}

/** Muta mai multe Pagini intr-un workspace (null = fara workspace). */
export async function assignPagesToWorkspace(pageIds: string[], workspaceId: string | null) {
  await checkWorkspace(workspaceId);
  let n = 0;
  for (const id of pageIds) {
    if (!(await getPage(id))) continue;
    await getDb().update(pages).set({ workspaceId }).where(eq(pages.id, id));
    n++;
  }
  return n;
}
