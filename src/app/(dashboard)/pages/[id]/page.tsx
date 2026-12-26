import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock, ExternalLink, Eye, Heart, MessageCircle, Repeat2, Users } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AiTag } from "@/components/ui/ai-tag";
import { AiPanel } from "@/components/ai-influencer/panel";
import { MarkSwitch } from "@/components/ai-influencer/mark";
import { aiPlan, listSounds } from "@/server/services/ai-influencer";
import { LinkButton } from "@/components/ui/button";
import { PlatformIcon } from "@/components/brand/platform-icons";
import { AreaChart } from "@/components/analytics/area-chart";
import { Avatar, GoalBar, LinkTabs } from "@/components/analytics/bits";
import { ConnectCta, ResyncButton } from "@/components/analytics/actions";
import { PageSettings } from "@/components/pages/page-settings";
import { ShopifyCard } from "@/components/pages/shopify-card";
import { AutopilotCard, PageContentGrid, PageToggles, ProfileCard, QueueGrid } from "@/components/pages/page-detail";
import { autopilotStatus } from "@/server/services/autopilot";
import { dayKeys, followerHistory, pageStats, publishedOnPage } from "@/server/services/analytics";
import { getPage, publicPage } from "@/server/services/pages";
import { listTemplates } from "@/server/services/templates";
import { listWorkspaces } from "@/server/services/workspaces";
import { listVideos } from "@/server/services/videos";
import { pageContentList } from "@/server/services/content";
import { calendar } from "@/server/services/posts";
import { vaultUnlocked } from "@/server/vault";
import { me } from "@/server/services/users";
import { fileUrl } from "@/server/config";
import { localDayKey } from "@/lib/timezone";
import { compact, pct, timeAgo, nowMs } from "@/lib/utils";

export const metadata = { title: "Page" };

type Tab = "overview" | "ai" | "queue" | "content" | "posted" | "settings";
const TABS: Tab[] = ["overview", "ai", "queue", "content", "posted", "settings"];

function Insight({ label, value, hint }: { label: string; value: React.ReactNode; hint: string }) {
  return (
    <div className="border-b border-r border-border px-4 py-3.5">
      <div className="text-xs text-subtle">{label}</div>
      <div className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</div>
      <div className="mt-0.5 text-[11px] text-subtle">{hint}</div>
    </div>
  );
}

export default async function PageDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const [page, user] = await Promise.all([getPage(id), me()]);
  if (!page) notFound();
  const isAdmin = user?.role === "admin";
  const canMark = isAdmin && (page.platform === "facebook" || page.platform === "instagram");
  const aiTab = isAdmin && page.aiInfluencer;
  const tab: Tab = TABS.includes(sp.tab as Tab) && (sp.tab !== "ai" || aiTab) ? (sp.tab as Tab) : "overview";
  const days = 30;
  const [stats, items, published] = await Promise.all([
    pageStats({ days }),
    calendar(nowMs() - days * 86_400_000, nowMs() + 30 * 86_400_000, id),
    publishedOnPage(id, days),
  ]);
  const s = stats.find((p) => p.id === id)!;
  const tz = page.timezone;
  const week = new Set(dayKeys(7, tz));
  const postedWeek = published.filter((t) => week.has(localDayKey(t.publishedAt, tz))).length;
  const queue = items
    .filter((t) => ["scheduled", "publishing", "failed", "draft"].includes(t.target.status) && (t.target.scheduledAt ?? Infinity) >= nowMs() - 86_400_000)
    .sort((a, b) => (a.target.scheduledAt ?? Infinity) - (b.target.scheduledAt ?? Infinity));
  const tabHref = (t: Tab) => `/pages/${id}${t === "overview" ? "" : `?tab=${t}`}`;
  const ins = page.insights ?? {};
  const isIg = page.platform === "instagram";

  let body: React.ReactNode = null;
  if (tab === "overview") {
    const keys = dayKeys(days, tz);
    const series = keys.map((k) => {
      const day = published.filter((t) => localDayKey(t.publishedAt, tz) === k);
      const [, m, d] = k.split("-").map(Number);
      return { label: `${d}/${m}`, value: day.reduce((a, t) => a + (t.views ?? 0), 0), extra: `${day.length} posts` };
    });
    const hist = await followerHistory(id, days);
    const fSeries = hist.filter((h) => h.followers != null).map((h) => {
      const [, m, d] = h.day.split("-").map(Number);
      return { label: `${d}/${m}`, value: h.followers! };
    });
    const fDelta = fSeries.length > 1 ? fSeries[fSeries.length - 1].value - fSeries[0].value : 0;
    const interactions = ins.interactions ?? (s.likesInRange + s.commentsInRange);
    body = (
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Followers over time" subtitle={`Daily follower count from ${isIg ? "Instagram" : "Facebook"}, saved at every stats refresh`}
              action={<span className="text-xs text-subtle">{fDelta >= 0 ? "+" : ""}{fDelta} in this range</span>} />
            <div className="px-5 pb-4 pt-5">
              {fSeries.length ? <AreaChart data={fSeries} color="#ffc542" unit="followers" height={200} />
                : <div className="py-10 text-center text-sm text-muted">The chart fills in after the first stats refresh. Connected pages refresh every 30 minutes.</div>}
            </div>
          </Card>
          <Card>
            <CardHeader title={`${isIg ? "Instagram" : "Facebook"} insights`} subtitle={ins.at ? `From Meta, last 28 days, updated ${timeAgo(ins.at)}` : "Shows up after the first stats refresh of a connected page"} />
            <div className="grid grid-cols-2 border-l border-t border-border md:grid-cols-3">
              <Insight label="Reach" value={compact(ins.reach ?? null)} hint="unique accounts, not views" />
              <Insight label="Profile views" value={compact(ins.profileViews ?? null)} hint="last 28 days" />
              <Insight label="Interactions" value={compact(interactions)} hint="likes, comments, shares, saves" />
              <Insight label="Comments" value={compact(ins.comments ?? s.commentsInRange)} hint="last 28 days" />
              <Insight label="Engagement per reach" value={pct(ins.reach ? interactions / ins.reach : null, 2)} hint="interactions divided by reach" />
              <Insight label="Views on our posts" value={compact(s.viewsInRange)} hint={`${compact(s.avgViews)} per post, last 30 days`} />
              {isIg && <Insight label="Accounts engaged" value={compact(ins.accountsEngaged ?? null)} hint="last 28 days" />}
              {isIg && <Insight label="Shares" value={compact(ins.shares ?? null)} hint="last 28 days" />}
              {isIg && <Insight label="Saves" value={compact(ins.saves ?? null)} hint="last 28 days" />}
              {!isIg && <Insight label="New follows" value={compact(ins.follows ?? null)} hint="last 28 days" />}
            </div>
          </Card>
          <Card>
            <CardHeader title="Views per day" subtitle="Views on posts published each day, last 30 days" />
            <div className="px-5 pb-4 pt-5"><AreaChart data={series} /></div>
          </Card>
        </div>
        <div className="space-y-5">
          <Card>
            <CardHeader title="Posting progress" subtitle="Today and this week, against the daily goal" />
            <div className="space-y-4 p-5">
              <div>
                <div className="mb-1.5 text-[13px]">Reels today</div>
                <GoalBar done={s.postedToday} goal={s.goalToday} />
              </div>
              <div>
                <div className="mb-1.5 text-[13px]">This week</div>
                <GoalBar done={postedWeek} goal={page.postsPerDay * 7} />
              </div>
              <div className="text-xs text-subtle">{s.scheduledToday} more scheduled today · {s.upcoming} in the queue</div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Profile and connections" subtitle="Bio and links for this page" />
            <ProfileCard page={{ id: page.id, bio: page.bio, bioLink: page.bioLink, profileUrl: page.profileUrl, storyLink: page.storyLink }} />
          </Card>
          <ShopifyCard pageId={page.id} domain={page.shopifyDomain} connected={s.shopifyConnected} />
        </div>
      </div>
    );
  } else if (tab === "ai") {
    const [plan, library, clips] = await Promise.all([aiPlan(id), listSounds(), listVideos()]);
    body = <AiPanel plan={plan} library={library} clips={clips.filter((v) => v.status === "ready").map((v) => ({ id: v.id, title: v.title }))} />;
  } else if (tab === "queue") {
    const ap = page.aiInfluencer ? null : await autopilotStatus(page);
    body = (
      <>
        {ap && <AutopilotCard page={{ id: page.id, autopilot: page.autopilot, active: page.active, postsPerDay: page.postsPerDay, repurpose: page.repurpose }} status={ap} />}
        <div className="mb-4 flex items-center justify-between">
          <div className="text-sm font-medium">Ready to post <span className="ml-1 text-subtle">{queue.length}</span></div>
          <LinkButton size="sm" variant="secondary" href={`/composer?page=${page.id}`}>Schedule more</LinkButton>
        </div>
        <QueueGrid timezone={tz} items={queue.map((t) => ({
          id: t.target.id, title: t.postTitle, thumbUrl: t.renderThumbUrl ?? t.videoThumbUrl, at: t.target.scheduledAt,
          status: t.target.status, renderStatus: t.renderStatus, caption: t.target.caption,
        }))} />
      </>
    );
  } else if (tab === "content") {
    const [linked, wsVideos] = await Promise.all([
      pageContentList(id),
      page.workspaceId ? listVideos({ workspaceId: page.workspaceId }) : listVideos(),
    ]);
    body = (
      <>
        <p className="mb-4 text-xs text-subtle">
          Clips this page posts from. {page.repurpose ? "Repurposing is on: every upload of a clip is a fresh file (0.2 to 1s trimmed at random, tiny speed, zoom and color changes)." : "Turn on Repurpose at the top to make every upload a fresh file."}
        </p>
        <PageContentGrid pageId={id}
          clips={linked.map((c) => ({ id: c.id, videoId: c.video.id, active: c.active, title: c.video.title, thumbUrl: fileUrl(c.video.thumbPath), posts: c.posts, views: c.views, createdAt: c.createdAt }))}
          available={wsVideos.filter((v) => v.status === "ready").map((v) => ({ id: v.id, title: v.title, thumbUrl: fileUrl(v.thumbPath) }))} />
      </>
    );
  } else if (tab === "posted") {
    body = (
      <>
        <div className="mb-4 text-sm font-medium">Posted content <span className="ml-1 text-subtle">{published.length} in the last 30 days</span></div>
        {published.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">Nothing published in the last 30 days.</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {published.map((t, i) => (
              <div key={t.id} className="overflow-hidden rounded-xl border border-border bg-card/70">
                <div className="relative aspect-[9/16] bg-bg-soft">
                  {t.thumbUrl && <img src={t.thumbUrl} alt="" className="h-full w-full object-cover" />}
                  <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                  {t.url && <a href={t.url} target="_blank" rel="noreferrer" aria-label="Open post" className="absolute right-2 top-2 rounded bg-black/70 p-1 text-white/80 hover:text-white"><ExternalLink className="h-3.5 w-3.5" /></a>}
                  <span className="absolute bottom-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px]">{new Date(t.publishedAt).toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric" })}</span>
                </div>
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs tabular-nums text-muted">
                  <span className="flex items-center gap-1"><Eye className="h-3 w-3" />{compact(t.views ?? 0)}</span>
                  <span className="flex items-center gap-1"><Heart className="h-3 w-3" />{compact(t.likes ?? 0)}</span>
                  <span className="flex items-center gap-1"><MessageCircle className="h-3 w-3" />{compact(t.comments ?? 0)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </>
    );
  } else {
    const [templates, workspaces] = await Promise.all([listTemplates(), listWorkspaces()]);
    body = (
      <div className="space-y-5">
      {canMark && (
        <Card>
          <CardHeader title="AI Influencer" subtitle="Only admins see this" />
          <div className="p-5"><MarkSwitch pageId={page.id} name={page.name} marked={page.aiInfluencer} detailed /></div>
        </Card>
      )}
      <Card>
        <CardHeader title="Settings" subtitle="Name, workspace, template, posting goal and anti-spam spacing" />
        <div className="p-5">
          <PageSettings
            page={{ ...publicPage(page), workspaceId: page.workspaceId ?? null }}
            connected={!!page.externalId}
            canHide={isAdmin && (await vaultUnlocked())}
            templates={templates.map((t) => ({ id: t.id, name: t.name, workspaceIds: t.workspaceIds }))}
            workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))}
          />
        </div>
      </Card>
      </div>
    );
  }

  return (
    <>
      <Link href="/pages" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" /> Pages</Link>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar src={page.avatarUrl} name={page.name} className="h-14 w-14 text-lg" />
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">{page.name}</h1>
            {page.aiInfluencer && <AiTag size="lg" className="my-1" />}
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              <PlatformIcon platform={page.platform} className="h-4 w-4" />
              {page.handle && <span>{page.handle}</span>}
              {s.workspaceName && <Link href={`/workspaces/${page.workspaceId}`} className="flex items-center gap-1.5 hover:text-fg"><span className="h-2 w-2 rounded-full" style={{ background: s.workspaceColor ?? undefined }} />{s.workspaceName}</Link>}
              {s.connected ? <Badge tone="ok">Connected</Badge> : <Badge tone={page.externalId ? "danger" : "neutral"}>{page.externalId ? "Reconnect needed" : "Not connected"}</Badge>}
              {page.repurpose && <Badge tone="violet"><Repeat2 className="h-3 w-3" />Repurposing</Badge>}
              {page.autopilot && !page.aiInfluencer && <Badge tone="volt">Autopilot · {page.postsPerDay}/day</Badge>}
              {page.hidden && <Badge tone="violet">Hidden</Badge>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PageToggles pageId={page.id} active={page.active} repurpose={page.repurpose} autopilot={page.aiInfluencer ? null : page.autopilot} />
          <ResyncButton pageId={page.id} />
          {!s.connected && (page.platform === "facebook" || page.platform === "instagram") && <ConnectCta label="Connect" workspaceId={page.workspaceId ?? undefined} />}
          <LinkButton size="sm" variant="primary" href={`/composer?page=${page.id}`}>Schedule post</LinkButton>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-border bg-card/70 px-4 py-3 text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-subtle" /><b className="tabular-nums text-fg">{compact(s.followers)}</b> followers</span>
        <span className="flex items-center gap-1.5"><Eye className="h-4 w-4 text-subtle" /><b className="tabular-nums text-fg">{compact(s.avgViews)}</b> avg views</span>
        <span className="flex items-center gap-1.5"><Repeat2 className="h-4 w-4 text-subtle" /><b className="tabular-nums text-fg">{s.postedToday}/{s.goalToday}</b> reels today</span>
        <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-subtle" /><b className="tabular-nums text-fg">{postedWeek}/{page.postsPerDay * 7}</b> this week</span>
        {s.statsError
          ? <span className="text-danger">Not up to date{s.statsAt ? `, numbers from ${timeAgo(s.statsAt)}` : ""}: {s.statsError}</span>
          : s.statsAt && <span className="text-subtle">Checked {timeAgo(s.statsAt)}</span>}
        <span className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-subtle" />{s.lastPostAt ? `Posted ${timeAgo(s.lastPostAt)}` : "Not posted yet"}</span>
      </div>

      <LinkTabs active={tab} tabs={[
        { id: "overview", label: "Overview", href: tabHref("overview") },
        ...(aiTab ? [{ id: "ai", label: "AI Influencer", href: tabHref("ai") }] : []),
        { id: "queue", label: "Queue", href: tabHref("queue"), count: queue.length },
        { id: "content", label: "Content", href: tabHref("content") },
        { id: "posted", label: "Posted", href: tabHref("posted"), count: published.length },
        { id: "settings", label: "Settings", href: tabHref("settings") },
      ]} />
      {body}
    </>
  );
}
