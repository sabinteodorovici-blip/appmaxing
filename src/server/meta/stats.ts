/**
 * Aduce cifrele din Meta: urmaritori pe Pagina / cont IG si vizualizari, like-uri, comentarii pe fiecare Reel publicat.
 * Ruleaza periodic in worker (toate conturile) si la cerere din interfata (doar contul curent).
 * Erorile pe o postare nu opresc restul: unele metrici lipsesc pentru postari foarte noi sau fara permisiuni.
 */
import { and, eq, gte, isNotNull, lt, or, isNull } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { ownedBy } from "../scope";
import { decrypt } from "./crypto";
import { graphGet } from "./graph";

const { pages, postTargets, pageStatsDaily } = schema;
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
  const views = (plays && firstValue(plays)) ?? (blue && firstValue(blue)) ?? (total && firstValue(total)) ?? null;
  return { views, likes: counts?.likes?.summary?.total_count ?? null, comments: counts?.comments?.summary?.total_count ?? null };
}

async function instagramPostStats(mediaId: string, token: string) {
  const [insights, counts] = await Promise.all([
    safe(() => graphGet<Insight>(`${mediaId}/insights`, { metric: "views" }, token)),
    safe(() => graphGet<{ like_count?: number; comments_count?: number }>(mediaId, { fields: "like_count,comments_count" }, token)),
  ]);
  return { views: insights ? firstValue(insights, "views") : null, likes: counts?.like_count ?? null, comments: counts?.comments_count ?? null };
}

export type StatsSyncResult = { pages: number; posts: number; errors: number };

/**
 * Actualizeaza cifrele. `maxAgeMs`: postarile citite mai recent de atat se sar.
 * `limit`: cate postari maxim intr-un apel (pe Vercel functia are timp limitat).
 */
export async function syncMetaStats(opts: { maxAgeMs?: number; limit?: number; days?: number } = {}): Promise<StatsSyncResult> {
  const db = getDb();
  const now = Date.now();
  const maxAge = opts.maxAgeMs ?? 30 * 60_000;
  const res: StatsSyncResult = { pages: 0, posts: 0, errors: 0 };
  const pageRows = await db
    .select()
    .from(pages)
    .where(and(await ownedBy(pages.ownerId), isNotNull(pages.externalId), isNotNull(pages.accessTokenEnc), eq(pages.tokenStatus, "ok")));
  const byId = new Map(pageRows.map((p) => [p.id, p]));

  for (const p of pageRows) {
    if (p.platform !== "facebook" && p.platform !== "instagram") continue;
    if (p.statsAt && now - p.statsAt < maxAge) continue;
    try {
      const token = decrypt(p.accessTokenEnc!);
      const r = await graphGet<{ followers_count?: number; fan_count?: number }>(
        p.externalId!,
        { fields: p.platform === "facebook" ? "followers_count,fan_count" : "followers_count" },
        token,
      );
      const followers = r.followers_count ?? r.fan_count ?? null;
      // Insights de cont: cel mult o data la 6 ore (sunt cifre pe 28 de zile).
      const insights = !p.insights?.at || now - p.insights.at > 6 * 3600_000 ? await accountInsights(p.platform, p.externalId!, token) : p.insights;
      await db.update(pages).set({ followers, insights, statsAt: now }).where(eq(pages.id, p.id));
      await db
        .insert(pageStatsDaily)
        .values({ pageId: p.id, day: utcDay(now), followers, reach: insights?.reach ?? null, updatedAt: now })
        .onConflictDoUpdate({
          target: [pageStatsDaily.pageId, pageStatsDaily.day],
          set: { followers, reach: insights?.reach ?? null, updatedAt: now },
        });
      res.pages++;
    } catch {
      res.errors++;
    }
  }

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
        or(isNull(postTargets.statsAt), lt(postTargets.statsAt, now - maxAge)),
      ),
    )
    .limit(opts.limit ?? 200);

  for (const t of targets) {
    const p = byId.get(t.pageId);
    if (!p) continue;
    try {
      const token = decrypt(p.accessTokenEnc!);
      const s = p.platform === "instagram" ? await instagramPostStats(t.externalId!, token) : await facebookPostStats(t.externalId!, token);
      await db
        .update(postTargets)
        .set({ views: s.views ?? t.views, likes: s.likes ?? t.likes, comments: s.comments ?? t.comments, statsAt: now })
        .where(eq(postTargets.id, t.id));
      res.posts++;
    } catch {
      res.errors++;
    }
  }
  return res;
}
