/**
 * Autopilot: fiecare Pagina cu autopilot pornit isi tine singura coada plina.
 * Ia clipurile active din tab-ul Content al Paginii (page_content) si le roteste:
 * urmatorul clip e cel folosit cel mai demult pe Pagina respectiva (sau niciodata).
 * Programarea trece prin createPost, deci respecta postsPerDay, orele active si pauzele anti-spam.
 */
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { runAs } from "../scope";
import { createPost, pageRules } from "./posts";
import { dailyLimit, warmupDay, WARMUP_RAMP } from "@/lib/schedule";

const { pages, pageContent, videos, postTargets } = schema;

/** Cate zile in avans tine autopilotul programate. */
export const AUTOPILOT_DAYS = 2;

type Page = typeof pages.$inferSelect;

/** Cate postari tine autopilotul programate: suma limitelor pe urmatoarele AUTOPILOT_DAYS zile (incalzirea inclusa). */
export function autopilotTarget(page: Page, now = Date.now()) {
  const rules = pageRules(page);
  let n = 0;
  for (let d = 0; d < AUTOPILOT_DAYS; d++) n += dailyLimit(rules, now + d * 86_400_000);
  return Math.min(n, 100);
}

/** Starea incalzirii pentru UI: ziua curenta (1..N), limita de azi, si cate zile mai are. Null = incalzita. */
export function warmupInfo(page: Page, now = Date.now()) {
  const rules = pageRules(page);
  const d = warmupDay(rules, now);
  if (d == null) return null;
  return { day: d + 1, days: WARMUP_RAMP.length, today: dailyLimit(rules, now), full: page.postsPerDay };
}

export type AutopilotPageResult = { pageId: string; name: string; queued: number; added: number; clips: number; error?: string };

/** Clipurile din rotatie, in ordinea in care vor fi folosite (primul = urmatorul). */
export async function rotationOrder(pageId: string) {
  const db = getDb();
  const rows = await db
    .select({
      videoId: videos.id,
      title: videos.title,
      thumbPath: videos.thumbPath,
      addedAt: pageContent.createdAt,
      lastUse: sql<string | number | null>`(
        select max(coalesce(t.scheduled_at, t.published_at)) from post_targets t
        join posts p on t.post_id = p.id join edits e on p.edit_id = e.id
        where e.video_id = "videos"."id" and t.page_id = ${pageId} and t.status <> 'canceled'
      )`,
    })
    .from(pageContent)
    .innerJoin(videos, eq(pageContent.videoId, videos.id))
    .where(and(eq(pageContent.pageId, pageId), eq(pageContent.active, true), eq(videos.status, "ready")))
    .orderBy(asc(pageContent.createdAt));
  return rows
    .map((r) => ({ ...r, lastUse: r.lastUse == null ? null : Number(r.lastUse) }))
    .sort((a, b) => (a.lastUse ?? -1) - (b.lastUse ?? -1) || a.addedAt - b.addedAt);
}

async function queuedCount(pageId: string, now: number) {
  const [r] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(postTargets)
    .where(and(eq(postTargets.pageId, pageId), inArray(postTargets.status, ["scheduled", "publishing"]), gte(postTargets.scheduledAt, now - 30 * 60_000)));
  return r?.n ?? 0;
}

/**
 * Umple coada Paginilor cu autopilot pana la postsPerDay * AUTOPILOT_DAYS postari programate.
 * Ruleaza ca sistem (worker) sau limitat la o Pagina (butonul "Fill now").
 */
export async function runAutopilot(opts: { pageId?: string; now?: number; log?: (m: string) => void } = {}): Promise<AutopilotPageResult[]> {
  const now = opts.now ?? Date.now();
  const log = opts.log ?? (() => {});
  const list = await getDb()
    .select()
    .from(pages)
    .where(and(eq(pages.autopilot, true), eq(pages.active, true), eq(pages.aiInfluencer, false), opts.pageId ? eq(pages.id, opts.pageId) : undefined));
  const out: AutopilotPageResult[] = [];
  for (const page of list) {
    const res: AutopilotPageResult = { pageId: page.id, name: page.name, queued: 0, added: 0, clips: 0 };
    out.push(res);
    try {
      const want = autopilotTarget(page, now);
      res.queued = await queuedCount(page.id, now);
      if (res.queued >= want) continue;
      const order = await rotationOrder(page.id);
      res.clips = order.length;
      if (!order.length) continue;
      // Ordinea se recalculeaza dupa fiecare programare: clipul tocmai pus trece la coada.
      const queue = [...order];
      for (let i = 0; res.queued + res.added < want && i < want; i++) {
        const next = queue.shift()!;
        await runAs(page.ownerId, () =>
          createPost({ videoId: next.videoId, pageIds: [page.id], schedule: { mode: "auto", startAt: now }, title: next.title }),
        );
        queue.push(next);
        res.added++;
      }
      if (res.added) log(`[autopilot] ${page.name}: +${res.added} postari (${res.queued + res.added} in coada, ${order.length} clipuri in rotatie)`);
    } catch (e) {
      res.error = (e as Error).message;
      log(`[autopilot] ${page.name}: ${res.error}`);
    }
  }
  return out;
}

/** Starea autopilotului pentru o Pagina (pentru UI). */
export async function autopilotStatus(page: Page) {
  const [order, queued] = await Promise.all([rotationOrder(page.id), queuedCount(page.id, Date.now())]);
  return { clips: order.length, queued, target: autopilotTarget(page), warmup: warmupInfo(page), next: order.slice(0, 5).map((o) => o.title) };
}

/** Pentru tab-ul Autopilot din workspace: statistici pe mai multe Pagini dintr-o data. */
export async function autopilotOverview(pageIds: string[]) {
  if (!pageIds.length) return {} as Record<string, { clips: number; queued: number }>;
  const db = getDb();
  const now = Date.now();
  const clips = await db
    .select({ pageId: pageContent.pageId, n: sql<number>`count(*)::int` })
    .from(pageContent)
    .innerJoin(videos, eq(pageContent.videoId, videos.id))
    .where(and(inArray(pageContent.pageId, pageIds), eq(pageContent.active, true), eq(videos.status, "ready")))
    .groupBy(pageContent.pageId);
  const queued = await db
    .select({ pageId: postTargets.pageId, n: sql<number>`count(*)::int` })
    .from(postTargets)
    .where(and(inArray(postTargets.pageId, pageIds), inArray(postTargets.status, ["scheduled", "publishing"]), gte(postTargets.scheduledAt, now - 30 * 60_000)))
    .groupBy(postTargets.pageId);
  const out: Record<string, { clips: number; queued: number }> = {};
  for (const id of pageIds) out[id] = { clips: clips.find((c) => c.pageId === id)?.n ?? 0, queued: queued.find((q) => q.pageId === id)?.n ?? 0 };
  return out;
}


/** Ce clipuri sunt in rotatie pe fiecare Pagina (perechi pagina-clip active). */
export async function rotationPairs(pageIds: string[]) {
  if (!pageIds.length) return [] as { pageId: string; videoId: string }[];
  return getDb()
    .select({ pageId: pageContent.pageId, videoId: pageContent.videoId })
    .from(pageContent)
    .where(and(inArray(pageContent.pageId, pageIds), eq(pageContent.active, true)));
}
