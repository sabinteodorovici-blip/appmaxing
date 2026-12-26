/**
 * Statistici pentru dashboard, Pages si Workspaces. Calculate din programari (post_targets) si din cifrele
 * aduse din Meta (vizualizari, like-uri, comentarii, urmaritori). Totul e filtrat pe contul curent.
 */
import { and, asc, eq, getTableColumns, gte, inArray, or, sql } from "drizzle-orm";
import { isGone } from "@/lib/gone-posts";
import { getDb, schema } from "../db/client";
import { fileUrl } from "../config";
import { localDayKey } from "@/lib/timezone";
import { ownedBy } from "../scope";
import { listPages, publicPage, type Page } from "./pages";
import { listWorkspaces, type Workspace } from "./workspaces";
import { listClients } from "./clients";

const { pages, pageReels, postTargets, posts, renders, edits, videos } = schema;
const DAY = 86_400_000;

type TargetRow = {
  externalId: string | null;
  publisher: string | null;
  id: string;
  pageId: string;
  postId: string;
  status: string;
  scheduledAt: number | null;
  publishedAt: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  externalUrl: string | null;
  error: string | null;
  title: string;
  renderThumb: string | null;
  videoThumb: string | null;
  /** Coperta de pe Facebook / Instagram, la reel-urile postate manual. */
  liveThumb?: string | null;
};

/** Postarile din AppMaxing (fara cele sterse intre timp) plus reel-urile puse direct pe Pagina, ca cifrele sa fie cele de pe Facebook / Instagram. */
async function loadTargets(since: number): Promise<TargetRow[]> {
  const [rows, reels, snaps] = await Promise.all([loadOwnTargets(since), loadReels(since - DAY), loadSnapshots()]);
  if (!reels.length) return rows;
  const live = new Map(reels.map((r) => [`${r.pageId}:${r.externalId}`, r]));
  const liveOf = (t: TargetRow) => (t.externalId ? live.get(`${t.pageId}:${t.externalId}`) : undefined);
  const present = rows.filter((t) => !(t.status === "published" && t.publisher === "meta" && t.externalId && isGone(t.publishedAt, !!liveOf(t), snaps.get(t.pageId))));
  const merged = present.map((t) => {
    const r = liveOf(t);
    // Views-urile doar cresc: cifra mai mare e cea mai noua.
    return r ? { ...t, views: Math.max(t.views ?? 0, r.views ?? 0), likes: r.likes ?? t.likes, comments: r.comments ?? t.comments } : t;
  });
  const ours = new Set(
    (
      await getDb()
        .select({ pageId: postTargets.pageId, externalId: postTargets.externalId })
        .from(postTargets)
        .where(inArray(postTargets.externalId, reels.map((r) => r.externalId)))
    ).map((t) => `${t.pageId}:${t.externalId}`),
  );
  const manual = reels
    .filter((r) => r.publishedAt! >= since && !ours.has(`${r.pageId}:${r.externalId}`))
    .map((r): TargetRow => ({
      id: `reel:${r.externalId}`,
      externalId: r.externalId,
      publisher: null,
      pageId: r.pageId,
      postId: "",
      status: "published",
      scheduledAt: null,
      publishedAt: r.publishedAt,
      views: r.views,
      likes: r.likes,
      comments: r.comments,
      externalUrl: r.url,
      error: null,
      title: r.title || "Untitled reel",
      renderThumb: null,
      videoThumb: null,
      liveThumb: r.thumbUrl,
    }));
  return [...merged, ...manual];
}

/** Pentru fiecare Pagina: cat acopera lista de reel-uri si cand a fost citita. */
async function loadSnapshots() {
  const rows = await getDb()
    .select({ pageId: pageReels.pageId, count: sql<number>`count(*)::int`, oldest: sql<string | null>`min(${pageReels.publishedAt})`, at: sql<string>`max(${pageReels.updatedAt})` })
    .from(pageReels)
    .groupBy(pageReels.pageId);
  return new Map(rows.map((r) => [r.pageId, { count: r.count, oldest: r.oldest == null ? null : Number(r.oldest), at: Number(r.at) }]));
}

async function loadReels(since: number) {
  return getDb()
    .select(getTableColumns(pageReels))
    .from(pageReels)
    .innerJoin(pages, eq(pageReels.pageId, pages.id))
    .where(and(await ownedBy(pages.ownerId), gte(pageReels.publishedAt, since)));
}

async function loadOwnTargets(since: number) {
  const rows = await getDb()
    .select({
      id: postTargets.id,
      externalId: postTargets.externalId,
      publisher: postTargets.publisher,
      pageId: postTargets.pageId,
      postId: postTargets.postId,
      status: postTargets.status,
      scheduledAt: postTargets.scheduledAt,
      publishedAt: postTargets.publishedAt,
      views: postTargets.views,
      likes: postTargets.likes,
      comments: postTargets.comments,
      externalUrl: postTargets.externalUrl,
      error: postTargets.error,
      title: posts.title,
      renderThumb: renders.thumbPath,
      videoThumb: videos.thumbPath,
    })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .leftJoin(renders, eq(postTargets.renderId, renders.id))
    .leftJoin(edits, eq(posts.editId, edits.id))
    .leftJoin(videos, eq(edits.videoId, videos.id))
    .where(
      and(
        await ownedBy(postTargets.ownerId),
        or(gte(postTargets.publishedAt, since), gte(postTargets.scheduledAt, since)),
        inArray(postTargets.status, ["scheduled", "publishing", "published", "failed"]),
      ),
    );
  return rows as TargetRow[];
}

/** Ultimele `days` zile, ca chei YYYY-MM-DD in fusul dat (ultima = azi). */
export function dayKeys(days: number, tz: string, now = Date.now()) {
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i--) keys.push(localDayKey(now - i * DAY, tz));
  return [...new Set(keys)];
}

const thumb = (t: TargetRow) => t.liveThumb ?? fileUrl(t.renderThumb ?? t.videoThumb);

/** Tot ce e publicat pe o Pagina in ultimele `days` zile, cele mai noi primele. */
export async function publishedOnPage(pageId: string, days: number) {
  const since = Date.now() - days * DAY;
  return (await loadTargets(since))
    .filter((t) => t.pageId === pageId && t.status === "published" && t.publishedAt != null && t.publishedAt >= since)
    .sort((a, b) => b.publishedAt! - a.publishedAt!)
    .map((t) => ({ id: t.id, publishedAt: t.publishedAt!, views: t.views, likes: t.likes, comments: t.comments, url: t.externalUrl, thumbUrl: thumb(t) }));
}

export type PageStat = ReturnType<typeof publicPage> & {
  workspaceName: string | null;
  workspaceColor: string | null;
  clientId: string | null;
  clientName: string | null;
  postedToday: number;
  scheduledToday: number;
  goalToday: number;
  postsInRange: number;
  viewsInRange: number;
  avgViews: number;
  likesInRange: number;
  commentsInRange: number;
  perDay: number[];
  lastPostAt: number | null;
  nextPostAt: number | null;
  upcoming: number;
  failed: number;
  attention: string | null;
};

function attentionFor(p: Page, upcoming: number): string | null {
  if (!p.active) return null;
  if (p.tokenStatus === "invalid") return "Login expired";
  if (p.tokenStatus === "missing") return "Access removed";
  if (p.tokenStatus === "no_permission") return "No post permission";
  if ((p.platform === "facebook" || p.platform === "instagram") && !p.externalId) return "Not connected";
  if (upcoming === 0) return "Nothing scheduled";
  return null;
}

/** Statistici pe fiecare Pagina pentru ultimele `days` zile. */
export async function pageStats(opts: { days?: number; workspaceId?: string | null } = {}) {
  const days = opts.days ?? 7;
  const now = Date.now();
  const since = now - days * DAY;
  const [pageRows, wss, clients, targets] = await Promise.all([listPages(false, opts.workspaceId ?? undefined), listWorkspaces(), listClients(), loadTargets(since - DAY)]);
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const wsById = new Map(wss.map((w) => [w.id, w]));
  const byPage = new Map<string, TargetRow[]>();
  for (const t of targets) {
    if (!byPage.has(t.pageId)) byPage.set(t.pageId, []);
    byPage.get(t.pageId)!.push(t);
  }
  return pageRows.map((p): PageStat => {
    const list = byPage.get(p.id) ?? [];
    const tz = p.timezone;
    const today = localDayKey(now, tz);
    const keys = dayKeys(days, tz, now);
    const published = list.filter((t) => t.status === "published" && t.publishedAt != null && t.publishedAt >= since);
    const perDay = keys.map((k) => published.filter((t) => localDayKey(t.publishedAt!, tz) === k).length);
    const upcomingList = list.filter((t) => t.status === "scheduled" && t.scheduledAt != null && t.scheduledAt >= now);
    const views = published.reduce((a, t) => a + (t.views ?? 0), 0);
    const ws = p.workspaceId ? wsById.get(p.workspaceId) : undefined;
    return {
      ...publicPage(p),
      workspaceName: ws?.name ?? null,
      workspaceColor: ws?.color ?? null,
      clientId: ws?.clientId ?? null,
      clientName: ws?.clientId ? (clientById.get(ws.clientId)?.name ?? null) : null,
      postedToday: published.filter((t) => localDayKey(t.publishedAt!, tz) === today).length,
      scheduledToday: upcomingList.filter((t) => localDayKey(t.scheduledAt!, tz) === today).length,
      goalToday: p.active ? p.postsPerDay : 0,
      postsInRange: published.length,
      viewsInRange: views,
      avgViews: published.length ? Math.round(views / published.length) : 0,
      likesInRange: published.reduce((a, t) => a + (t.likes ?? 0), 0),
      commentsInRange: published.reduce((a, t) => a + (t.comments ?? 0), 0),
      perDay,
      lastPostAt: published.reduce<number | null>((a, t) => (a == null || t.publishedAt! > a ? t.publishedAt! : a), null),
      nextPostAt: upcomingList.reduce<number | null>((a, t) => (a == null || t.scheduledAt! < a ? t.scheduledAt! : a), null),
      upcoming: upcomingList.length,
      failed: list.filter((t) => t.status === "failed").length,
      attention: attentionFor(p, upcomingList.length),
    };
  });
}

export type WorkspaceStat = Workspace & {
  pages: number;
  activePages: number;
  platforms: Record<string, number>;
  postedToday: number;
  goalToday: number;
  postsInRange: number;
  viewsInRange: number;
  followers: number;
  attention: number;
  status: "no_pages" | "not_started" | "behind" | "goal_met";
};

function groupWorkspaces(stats: PageStat[], wss: Workspace[]): WorkspaceStat[] {
  return wss.map((w) => {
    const ps = stats.filter((p) => p.workspaceId === w.id);
    const postedToday = ps.reduce((a, p) => a + p.postedToday, 0);
    const goalToday = ps.reduce((a, p) => a + p.goalToday, 0);
    const platforms: Record<string, number> = {};
    ps.forEach((p) => (platforms[p.platform] = (platforms[p.platform] ?? 0) + 1));
    return {
      ...w,
      pages: ps.length,
      activePages: ps.filter((p) => p.active).length,
      platforms,
      postedToday,
      goalToday,
      postsInRange: ps.reduce((a, p) => a + p.postsInRange, 0),
      viewsInRange: ps.reduce((a, p) => a + p.viewsInRange, 0),
      followers: ps.reduce((a, p) => a + (p.followers ?? 0), 0),
      attention: ps.filter((p) => p.attention).length,
      status: ps.length === 0 ? "no_pages" : postedToday === 0 ? "not_started" : postedToday >= goalToday ? "goal_met" : "behind",
    };
  });
}

export async function workspaceStats(days = 7) {
  const [stats, wss] = await Promise.all([pageStats({ days }), listWorkspaces()]);
  return { workspaces: groupWorkspaces(stats, wss), unassigned: stats.filter((p) => !p.workspaceId).length };
}

/** Totul pentru dashboard: KPI, grafic pe zile, top postari, top workspace, azi, ce are nevoie de tine. */
export async function dashboard(opts: { days?: number; workspaceId?: string | null; clientId?: string | null } = {}) {
  const days = opts.days ?? 7;
  const now = Date.now();
  const since = now - days * DAY;
  const prevSince = since - days * DAY;
  const [allStats, allWss, targetsAll] = await Promise.all([pageStats({ days }), listWorkspaces(), loadTargets(prevSince - DAY)]);
  // clientId "none" = ce nu e inca pus la un client
  const clientId = opts.clientId === "none" ? null : opts.clientId;
  const wss = opts.clientId ? allWss.filter((w) => w.clientId === clientId) : allWss;
  const stats = allStats.filter((p) => (!opts.workspaceId || p.workspaceId === opts.workspaceId) && (!opts.clientId || p.clientId === clientId));
  const pageById = new Map(stats.map((p) => [p.id, p]));
  const targets = targetsAll.filter((t) => pageById.has(t.pageId));
  const tz = "Europe/Bucharest";
  const keys = dayKeys(days, tz, now);

  const pub = (from: number, to: number) => targets.filter((t) => t.status === "published" && t.publishedAt != null && t.publishedAt >= from && t.publishedAt < to);
  const cur = pub(since, now + 1);
  const prev = pub(prevSince, since);
  const sum = (l: TargetRow[], k: "views" | "likes" | "comments") => l.reduce((a, t) => a + (t[k] ?? 0), 0);
  const views = sum(cur, "views");
  const prevViews = sum(prev, "views");
  const interactions = sum(cur, "likes") + sum(cur, "comments");
  const followers = stats.reduce((a, p) => a + (p.followers ?? 0), 0);

  // Serii pe zile: total si pe workspace
  const series = keys.map((k) => {
    const day = cur.filter((t) => localDayKey(t.publishedAt!, tz) === k);
    const byWs: Record<string, number> = {};
    for (const t of day) {
      const w = pageById.get(t.pageId)?.workspaceId ?? "none";
      byWs[w] = (byWs[w] ?? 0) + (t.views ?? 0);
    }
    return { day: k, views: sum(day, "views"), posts: day.length, byWorkspace: byWs };
  });

  const topPosts = [...cur]
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0) || (b.publishedAt ?? 0) - (a.publishedAt ?? 0))
    .slice(0, 6)
    .map((t) => {
      const p = pageById.get(t.pageId)!;
      return {
        id: t.id,
        title: t.title,
        pageName: p.name,
        platform: p.platform,
        aiInfluencer: !!p.aiInfluencer,
        avatarUrl: p.avatarUrl,
        views: t.views,
        likes: t.likes,
        comments: t.comments,
        publishedAt: t.publishedAt,
        url: t.externalUrl,
        thumbUrl: thumb(t),
      };
    });

  const wsStats = groupWorkspaces(stats, wss).sort((a, b) => b.viewsInRange - a.viewsInRange || b.postsInRange - a.postsInRange);

  const todayKey = localDayKey(now, tz);
  const todayList = targets
    .filter((t) => (t.status === "scheduled" || t.status === "publishing") && t.scheduledAt != null && localDayKey(t.scheduledAt, tz) === todayKey)
    .sort((a, b) => a.scheduledAt! - b.scheduledAt!);
  const lastHour = targets.filter((t) => t.status === "published" && t.publishedAt != null && t.publishedAt >= now - 3600_000).length;
  const upcomingAll = targets
    .filter((t) => t.status === "scheduled" && t.scheduledAt != null && t.scheduledAt >= now)
    .sort((a, b) => a.scheduledAt! - b.scheduledAt!)
    .slice(0, 50)
    .map((t) => {
      const p = pageById.get(t.pageId)!;
      return { id: t.id, title: t.title, pageName: p.name, platform: p.platform, aiInfluencer: !!p.aiInfluencer, avatarUrl: p.avatarUrl, at: t.scheduledAt!, thumbUrl: thumb(t) };
    });

  const failed = targets
    .filter((t) => t.status === "failed" && (t.scheduledAt ?? 0) >= since)
    .slice(0, 20)
    .map((t) => ({ id: t.id, postId: t.postId, title: t.title, pageName: pageById.get(t.pageId)!.name, aiInfluencer: !!pageById.get(t.pageId)!.aiInfluencer, error: t.error }));

  return {
    days,
    kpi: {
      views,
      viewsChange: prevViews > 0 ? (views - prevViews) / prevViews : null,
      posts: cur.length,
      postsChange: prev.length > 0 ? (cur.length - prev.length) / prev.length : null,
      avgViews: cur.length ? Math.round(views / cur.length) : 0,
      engagement: views > 0 ? interactions / views : null,
      interactions,
      followers,
      pages: stats.length,
      activePages: stats.filter((p) => p.active).length,
      connectedPages: stats.filter((p) => p.connected).length,
    },
    series,
    workspaces: wsStats.map((w) => ({ id: w.id, name: w.name, color: w.color })),
    topPosts,
    topWorkspaces: wsStats.slice(0, 3),
    today: {
      posted: stats.reduce((a, p) => a + p.postedToday, 0),
      goal: stats.reduce((a, p) => a + p.goalToday, 0),
      liveNow: targets.filter((t) => t.status === "publishing").length,
      lastHour,
      upcomingToday: todayList.length,
    },
    upcoming: upcomingAll,
    attention: {
      disconnected: stats.filter((p) => p.attention && p.attention !== "Nothing scheduled"),
      noContent: stats.filter((p) => p.attention === "Nothing scheduled"),
      failed,
    },
    /** Paginile care n-au putut fi citite: cifrele lor sunt cele de la ultima citire buna. */
    notUpdated: stats.filter((p) => p.statsError).map((p) => p.name),
    statsUpdatedAt: stats.reduce<number | null>((a, p) => (p.statsAt && (!a || p.statsAt > a) ? p.statsAt : a), null),
  };
}
export type Dashboard = Awaited<ReturnType<typeof dashboard>>;

/** Numar de postari publicate de cont (pentru admin si rapoarte). */
export async function publishedCount() {
  const [r] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(postTargets)
    .where(and(eq(postTargets.status, "published"), await ownedBy(postTargets.ownerId)));
  return r?.n ?? 0;
}

/** Urmaritorii pe zile (din sincronizarile cu Meta), ultimele `days` zile, chei YYYY-MM-DD (UTC). */
export async function followerHistory(pageId: string, days = 30) {
  const { pageStatsDaily } = schema;
  const since = new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
  return getDb()
    .select({ day: pageStatsDaily.day, followers: pageStatsDaily.followers, reach: pageStatsDaily.reach })
    .from(pageStatsDaily)
    .where(and(eq(pageStatsDaily.pageId, pageId), gte(pageStatsDaily.day, since)))
    .orderBy(asc(pageStatsDaily.day));
}
