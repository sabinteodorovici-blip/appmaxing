/**
 * Aduce din Meta numele, poza si urmaritorii fiecarei Pagini / cont IG, plus vizualizari, like-uri si comentarii
 * pe fiecare Reel (si cele postate manual).
 * Ruleaza periodic in worker (toate conturile) si la cerere din interfata (doar contul curent).
 * Erorile pe o postare nu opresc restul: unele metrici lipsesc pentru postari foarte noi sau fara permisiuni.
 */
import { and, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql, type Column } from "drizzle-orm";
import { isGone } from "@/lib/gone-posts";
import { getDb, schema } from "../db/client";
import { ownedBy } from "../scope";
import { decrypt } from "./crypto";
import { graphGet } from "./graph";
import { listLiveReels, pool, type LiveReel } from "./page-reels";

const { pages, postTargets, pageStatsDaily, pageReels } = schema;
type PageRow = typeof pages.$inferSelect;
type PageInsights = NonNullable<typeof pages.$inferSelect.insights>;

/** O metrica pe rand: daca Meta a scos una din API, restul merg mai departe. */
async function metric(path: string, params: Record<string, string>, token: string, name: string) {
  const r = await safe(() => graphGet<Insight>(path, { ...params, metric: name }, token));
  if (!r?.data?.length) return null;
  const row = r.data[0];
  if (row.total_value?.value != null) return row.total_value.value;
  const vals = row.values ?? [];
  return vals.length ? (vals[vals.length - 1].value ?? null) : null;
}

/** Cifrele contului pe ultimele 28 de zile (reach, profile views, interactiuni...). */
export async function accountInsights(platform: string, externalId: string, token: string): Promise<PageInsights> {
  const now = Date.now();
  if (platform === "instagram") {
    const p = {
      period: "day",
      metric_type: "total_value",
      since: String(Math.floor((now - 28 * 86_400_000) / 1000)),
      until: String(Math.floor(now / 1000)),
    };
    const path = `${externalId}/insights`;
    const [reach, profileViews, accountsEngaged, interactions, likes, comments, shares, saves, follows] = await Promise.all(
      ["reach", "profile_views", "accounts_engaged", "total_interactions", "likes", "comments", "shares", "saves", "follows_and_unfollows"].map((m) =>
        metric(path, p, token, m),
      ),
    );
    return { reach, profileViews, accountsEngaged, interactions, likes, comments, shares, saves, follows, at: now };
  }
  const p = { period: "days_28" };
  const path = `${externalId}/insights`;
  const [reach, interactions, profileViews, follows, impressions] = await Promise.all(
    // page_impressions_unique a fost scos de Meta (iunie 2026); inlocuitorul e page_total_media_view_unique.
    ["page_total_media_view_unique", "page_post_engagements", "page_views_total", "page_daily_follows_unique", "page_media_view"].map((m) =>
      metric(path, p, token, m),
    ),
  );
  return { reach, interactions, profileViews, follows, impressions, at: now };
}

const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10);

type Insight = { data?: Array<{ name: string; values?: Array<{ value: number }>; total_value?: { value: number } }> };

function firstValue(r: Insight, name?: string) {
  const row = name ? r.data?.find((d) => d.name === name) : r.data?.[0];
  return row?.values?.[0]?.value ?? row?.total_value?.value ?? null;
}

async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

async function facebookPostStats(videoId: string, token: string) {
  // Fiecare metrica separat: daca una nu e valida pentru Reel (ex. total_video_views), Meta respinge tot apelul.
  const one = (m: string) => safe(() => graphGet<Insight>(`${videoId}/video_insights`, { metric: m }, token));
  // `views` e cifra pe care o arata Facebook; metricile de mai jos raman ca rezerva.
  const node = await safe(() => graphGet<{ views?: number }>(videoId, { fields: "views" }, token));
  const [plays, blue, total, counts] = await Promise.all([
    one("fb_reels_total_plays"),
    one("blue_reels_play_count"),
    one("total_video_views"),
    safe(() =>
      graphGet<{ likes?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } } }>(
        videoId,
        { fields: "likes.limit(0).summary(true),comments.limit(0).summary(true)" },
        token,
      ),
    ),
  ]);
  const views = node?.views ?? (plays && firstValue(plays)) ?? (blue && firstValue(blue)) ?? (total && firstValue(total)) ?? null;
  return { views, likes: counts?.likes?.summary?.total_count ?? null, comments: counts?.comments?.summary?.total_count ?? null };
}

async function instagramPostStats(mediaId: string, token: string) {
  const [insights, counts] = await Promise.all([
    safe(() => graphGet<Insight>(`${mediaId}/insights`, { metric: "views" }, token)),
    safe(() => graphGet<{ like_count?: number; comments_count?: number }>(mediaId, { fields: "like_count,comments_count" }, token)),
  ]);
  return { views: insights ? firstValue(insights, "views") : null, likes: counts?.like_count ?? null, comments: counts?.comments_count ?? null };
}

/** Ce s-a schimbat la o Pagina fata de ce era in AppMaxing. */
export type PageChange = { field: "name" | "photo" | "followers" | "views" | "reels"; from: string | number | null; to: string | number | null };
export type PageCheck = {
  pageId: string;
  name: string;
  platform: string;
  /** De ce n-a putut fi citita; cifrele din site sunt atunci cele vechi. */
  error: string | null;
  changes: PageChange[];
  /** Postari din ultimele 30 de zile la care Meta n-a dat views. */
  unreadPosts: number;
  /** Postari din AppMaxing care nu mai sunt pe Pagina (sterse sau arhivate). */
  gonePosts: number;
};
export type StatsSyncResult = { pages: number; posts: number; errors: number; checks: PageCheck[] };

export type PageBefore = Pick<PageRow, "name" | "avatarUrl" | "followers">;
/** Adresa pozei are o semnatura care se schimba la fiecare citire: comparam doar fisierul. */
const photoKey = (u: string | null) => (u && URL.canParse(u) ? new URL(u).pathname : u);

const NOT_CONNECTED: Record<string, string> = {
  invalid: "The login expired. Reconnect the account in Connections.",
  missing: "Meta no longer gives access to this Page. Reconnect and tick it.",
  no_permission: "This login has no permission to manage the Page.",
};

async function saveReels(pageId: string, reels: LiveReel[], now: number) {
  const db = getDb();
  if (reels.length) {
    const fresh = (c: Column) => sql.raw(`excluded."${c.name}"`);
    await db
      .insert(pageReels)
      .values(reels.map((r) => ({ pageId, ...r, updatedAt: now })))
      .onConflictDoUpdate({
        target: [pageReels.pageId, pageReels.externalId],
        set: {
          url: fresh(pageReels.url),
          title: fresh(pageReels.title),
          thumbUrl: fresh(pageReels.thumbUrl),
          publishedAt: fresh(pageReels.publishedAt),
          views: sql`coalesce(${fresh(pageReels.views)}, ${pageReels.views})`,
          likes: sql`coalesce(${fresh(pageReels.likes)}, ${pageReels.likes})`,
          comments: sql`coalesce(${fresh(pageReels.comments)}, ${pageReels.comments})`,
          updatedAt: now,
        },
      });
  }
  // Ce nu mai e in lista a fost sters de pe Pagina (sau e prea vechi ca sa mai conteze).
  await db.delete(pageReels).where(and(eq(pageReels.pageId, pageId), lt(pageReels.updatedAt, now)));
}

const totalViews = (rows: Array<{ views: number | null }>) => rows.reduce((a, r) => a + (r.views ?? 0), 0);

/** Citeste o Pagina din Meta, scrie ce e diferit si spune ce s-a schimbat. Nu arunca: eroarea ramane pe Pagina. */
async function syncPage(p: PageRow, now: number, before: PageBefore | undefined, force: boolean) {
  const db = getDb();
  const check: PageCheck = { pageId: p.id, name: p.name, platform: p.platform, error: null, changes: [], unreadPosts: 0, gonePosts: 0 };
  const was = before ?? p;
  let reels: LiveReel[] = [];
  try {
    if (!p.accessTokenEnc || p.tokenStatus !== "ok") throw new Error(NOT_CONNECTED[p.tokenStatus] ?? "This Page is not connected to Meta.");
    const token = decrypt(p.accessTokenEnc);
    const ig = p.platform === "instagram";
    const r = await graphGet<{ name?: string; username?: string; followers_count?: number; fan_count?: number; profile_picture_url?: string; picture?: { data?: { url?: string } } }>(
      p.externalId!,
      { fields: ig ? "username,followers_count,profile_picture_url" : "name,followers_count,fan_count,picture{url}" },
      token,
    );
    const name = (ig ? r.username && `@${r.username}` : r.name) || p.name;
    const avatarUrl = (ig ? r.profile_picture_url : r.picture?.data?.url) ?? p.avatarUrl;
    const followers = r.followers_count ?? r.fan_count ?? null;
    check.name = name;
    if (name !== was.name) check.changes.push({ field: "name", from: was.name, to: name });
    if (photoKey(avatarUrl) !== photoKey(was.avatarUrl)) check.changes.push({ field: "photo", from: null, to: null });
    if (followers !== was.followers) check.changes.push({ field: "followers", from: was.followers, to: followers });

    // Insights de cont: cel mult o data la 6 ore (sunt cifre pe 28 de zile), afara de cererea explicita.
    const insights = force || !p.insights?.at || now - p.insights.at > 6 * 3600_000 ? await accountInsights(p.platform, p.externalId!, token) : p.insights;
    await db.update(pages).set({ name, ...(ig ? { handle: name } : {}), avatarUrl, followers, insights }).where(eq(pages.id, p.id));
    await db
      .insert(pageStatsDaily)
      .values({ pageId: p.id, day: utcDay(now), followers, reach: insights?.reach ?? null, updatedAt: now })
      .onConflictDoUpdate({ target: [pageStatsDaily.pageId, pageStatsDaily.day], set: { followers, reach: insights?.reach ?? null, updatedAt: now } });

    reels = await listLiveReels(p.platform, p.externalId!, token);
    const old = await db.select({ views: pageReels.views }).from(pageReels).where(eq(pageReels.pageId, p.id));
    await saveReels(p.id, reels, now);
    const cur = await db.select({ views: pageReels.views }).from(pageReels).where(eq(pageReels.pageId, p.id));
    if (cur.length !== old.length) check.changes.push({ field: "reels", from: old.length, to: cur.length });
    if (totalViews(cur) !== totalViews(old)) check.changes.push({ field: "views", from: totalViews(old), to: totalViews(cur) });
    await db.update(pages).set({ statsAt: now, statsError: null }).where(eq(pages.id, p.id));
  } catch (e) {
    check.error = (e as Error).message.slice(0, 300);
    await db.update(pages).set({ statsError: check.error }).where(eq(pages.id, p.id));
  }
  return { check, reels };
}

/**
 * Actualizeaza cifrele. `maxAgeMs`: ce a fost citit mai recent de atat se sare.
 * `limit`: cate postari maxim intr-un apel (pe Vercel functia are timp limitat).
 * `pageId`: doar Pagina asta. `before`: cum arata Paginile inainte, daca altcineva le-a atins deja (vezi resync.ts).
 */
export async function syncMetaStats(
  opts: { maxAgeMs?: number; limit?: number; days?: number; pageId?: string; before?: Map<string, PageBefore> } = {},
): Promise<StatsSyncResult> {
  const db = getDb();
  const now = Date.now();
  const maxAge = opts.maxAgeMs ?? 30 * 60_000;
  const pageRows = await db
    .select()
    .from(pages)
    .where(and(await ownedBy(pages.ownerId), inArray(pages.platform, ["facebook", "instagram"]), isNotNull(pages.externalId), opts.pageId ? eq(pages.id, opts.pageId) : undefined));
  const byId = new Map(pageRows.map((p) => [p.id, p]));
  const due = pageRows.filter((p) => !p.statsAt || now - p.statsAt >= maxAge);
  const done = await pool(due, 5, (p) => syncPage(p, now, opts.before?.get(p.id), maxAge === 0));
  const checks = new Map(done.map((d) => [d.check.pageId, d.check]));
  const reels = new Map(done.flatMap((d) => d.reels.map((r) => [`${d.check.pageId}:${r.externalId}`, r] as const)));
  const snapshots = new Map(
    done.map((d) => [d.check.pageId, { count: d.reels.length, oldest: d.reels.reduce<number | null>((a, r) => (r.publishedAt && (!a || r.publishedAt < a) ? r.publishedAt : a), null), at: now }]),
  );
  const res: StatsSyncResult = { pages: done.filter((d) => !d.check.error).length, posts: 0, errors: done.filter((d) => d.check.error).length, checks: [...checks.values()] };

  const since = now - (opts.days ?? 30) * 86_400_000;
  const targets = await db
    .select()
    .from(postTargets)
    .where(
      and(
        await ownedBy(postTargets.ownerId),
        eq(postTargets.status, "published"),
        eq(postTargets.publisher, "meta"),
        isNotNull(postTargets.externalId),
        gte(postTargets.publishedAt, since),
        opts.pageId ? eq(postTargets.pageId, opts.pageId) : undefined,
        or(isNull(postTargets.statsAt), lte(postTargets.statsAt, now - maxAge)),
      ),
    )
    .limit(opts.limit ?? 200);

  await pool(targets, 8, async (t) => {
    const p = byId.get(t.pageId);
    // Pagina necitibila e deja raportata; n-are rost sa intrebam si de fiecare postare a ei.
    if (!p?.accessTokenEnc || p.tokenStatus !== "ok" || checks.get(p.id)?.error) return;
    try {
      const live = reels.get(`${p.id}:${t.externalId}`);
      if (isGone(t.publishedAt, !!live, snapshots.get(p.id))) {
        await db.update(postTargets).set({ statsAt: now }).where(eq(postTargets.id, t.id));
        const c = checks.get(p.id);
        if (c) c.gonePosts++;
        return;
      }
      const token = decrypt(p.accessTokenEnc);
      const s = live?.views != null ? live : p.platform === "instagram" ? await instagramPostStats(t.externalId!, token) : await facebookPostStats(t.externalId!, token);
      if (s.views == null) throw new Error("no views");
      await db
        .update(postTargets)
        .set({ views: s.views, likes: s.likes ?? t.likes, comments: s.comments ?? t.comments, statsAt: now })
        .where(eq(postTargets.id, t.id));
      res.posts++;
    } catch {
      res.errors++;
      const c = checks.get(t.pageId);
      if (c) c.unreadPosts++;
    }
  });
  return res;
}
