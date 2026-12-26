import { MAX_REELS } from "@/lib/gone-posts";
import { graphGet, graphGetAll, MetaError } from "./graph";

/** Un reel de pe Pagina, indiferent cum a fost postat (manual sau din AppMaxing). */
export type LiveReel = {
  externalId: string;
  url: string | null;
  title: string;
  thumbUrl: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  publishedAt: number | null;
};

/** Pe Instagram views-urile se cer cu cate un apel pe clip: le luam doar la cele din perioada aratata in site. */
const IG_VIEWS_DAYS = 30;

const when = (s?: string) => (s ? Date.parse(s.replace(/\+0000$/, "Z")) || null : null);
const firstLine = (s?: string) => (s ?? "").split("\n")[0].trim().slice(0, 160);

/** Ruleaza `fn` pe toate elementele, cel mult `n` odata. */
export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

type Count = { summary?: { total_count?: number } };
type FbReel = { id: string; description?: string; created_time?: string; views?: number; picture?: string; likes?: Count; comments?: Count };

async function facebookReels(externalId: string, token: string): Promise<LiveReel[]> {
  const list = (fields: string) => graphGetAll<FbReel>(`${externalId}/video_reels`, { fields, limit: 50 }, token, MAX_REELS);
  const base = "id,description,created_time,views";
  const rows = await list(`${base},picture,likes.limit(0).summary(true),comments.limit(0).summary(true)`).catch((e) => {
    // Daca Meta refuza un camp in plus, views-urile raman mai importante decat like-urile.
    if (e instanceof MetaError && !e.isAuth && !e.isRateLimit) return list(base);
    throw e;
  });
  return rows.map((r) => ({
    externalId: r.id,
    url: `https://www.facebook.com/reel/${r.id}`,
    title: firstLine(r.description),
    thumbUrl: r.picture ?? null,
    views: typeof r.views === "number" ? r.views : null,
    likes: r.likes?.summary?.total_count ?? null,
    comments: r.comments?.summary?.total_count ?? null,
    publishedAt: when(r.created_time),
  }));
}

type IgMedia = { id: string; caption?: string; permalink?: string; timestamp?: string; media_type?: string; thumbnail_url?: string; like_count?: number; comments_count?: number };

async function instagramReels(externalId: string, token: string): Promise<LiveReel[]> {
  const fields = "id,caption,permalink,timestamp,media_type,thumbnail_url,like_count,comments_count";
  const media = (await graphGetAll<IgMedia>(`${externalId}/media`, { fields, limit: 50 }, token, MAX_REELS)).filter((m) => m.media_type === "VIDEO");
  const since = Date.now() - IG_VIEWS_DAYS * 86_400_000;
  return pool(media, 8, async (m) => {
    const publishedAt = when(m.timestamp);
    const insights =
      (publishedAt ?? 0) >= since
        ? await graphGet<{ data?: Array<{ values?: Array<{ value: number }>; total_value?: { value: number } }> }>(`${m.id}/insights`, { metric: "views" }, token).catch(() => null)
        : null;
    const row = insights?.data?.[0];
    return {
      externalId: m.id,
      url: m.permalink ?? null,
      title: firstLine(m.caption),
      thumbUrl: m.thumbnail_url ?? null,
      views: row?.values?.[0]?.value ?? row?.total_value?.value ?? null,
      likes: m.like_count ?? null,
      comments: m.comments_count ?? null,
      publishedAt,
    };
  });
}

export function listLiveReels(platform: string, externalId: string, token: string) {
  return platform === "instagram" ? instagramReels(externalId, token) : facebookReels(externalId, token);
}
