import Link from "next/link";
import { AlertTriangle, ArrowRight, CalendarClock, CircleAlert, ExternalLink, Eye, Heart, Layers, MessageCircle, PlugZap, Trophy } from "lucide-react";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AiTag } from "@/components/ui/ai-tag";
import { PlatformIcon } from "@/components/brand/platform-icons";
import { AreaChart } from "@/components/analytics/area-chart";
import { Avatar, KpiRow, LinkTabs } from "@/components/analytics/bits";
import { ConnectCta, ParamSelect, ResyncButton } from "@/components/analytics/actions";
import { dashboard, type Dashboard } from "@/server/services/analytics";
import { me } from "@/server/services/users";
import { listClients } from "@/server/services/clients";
import { listWorkspaces } from "@/server/services/workspaces";
import { compact, pct, timeAgo, timeUntil } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

const RANGES = [
  { value: "7", label: "Last 7 days" },
  { value: "14", label: "Last 14 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];

function dayLabel(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const tab = sp.tab === "analytics" || sp.tab === "status" ? sp.tab : "overview";
  const days = [7, 14, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 7;
  const [user, allWss, clients] = await Promise.all([me(), listWorkspaces(), listClients()]);
  const client = sp.client === "none" || clients.some((c) => c.id === sp.client) ? sp.client! : "";
  const wss = client ? allWss.filter((w) => (w.clientId ?? "none") === client) : allWss;
  // Un workspace ales inainte, care nu e al clientului curent, nu mai filtreaza nimic.
  const ws = tab === "analytics" && wss.some((w) => w.id === sp.ws) ? sp.ws! : "";
  const d = await dashboard({ days, workspaceId: ws || null, clientId: client || null });
  const need = d.attention.disconnected.length + d.attention.noContent.length + d.attention.failed.length;
  const qs = (t: string) => `/?${new URLSearchParams({ ...(t !== "overview" ? { tab: t } : {}), ...(days !== 7 ? { days: String(days) } : {}), ...(client ? { client } : {}) })}`;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight">Dashboard</h1>
          <div className="mt-1 flex flex-wrap items-center gap-4 text-sm text-muted">
            <span>Hi {user?.name.split(" ")[0]}, here is how your Pages are doing.</span>
            {need > 0 && (
              <Link href={qs("status")} className="flex items-center gap-1.5 text-warn hover:underline">
                <CircleAlert className="h-4 w-4" /> {need} {need === 1 ? "thing needs" : "things need"} you
              </Link>
            )}
            <span className="flex items-center gap-1.5"><CalendarClock className="h-4 w-4" /> {d.today.posted} of {d.today.goal} posts done today</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {clients.length > 0 && (
            <ParamSelect name="client" value={client} className="h-9 w-auto min-w-32 text-[13px]"
              options={[{ value: "", label: "All clients" }, ...clients.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: "No client" }]} />
          )}
          <ParamSelect name="days" value={String(days)} options={RANGES} />
          <ResyncButton />
        </div>
      </div>

      <LinkTabs active={tab} tabs={[
        { id: "overview", label: "Overview", href: qs("overview") },
        { id: "analytics", label: "Analytics", href: qs("analytics") },
        { id: "status", label: "Status", href: qs("status"), count: need || undefined },
      ]} />

      {d.kpi.pages === 0 && client ? (
        <EmptyState icon={<Layers className="h-5 w-5" />} title="No Pages for this client yet"
          text="Set this client on a workspace and the Pages in it show up here." action={<LinkButton size="sm" variant="secondary" href="/workspaces">Open workspaces</LinkButton>} />
      ) : d.kpi.pages === 0 && !ws ? (
        <EmptyState icon={<PlugZap className="h-5 w-5" />} title="Connect your first account"
          text="Connect Facebook Pages and Instagram accounts. They show up in Pages, grouped by workspace, with posts and views per day."
          action={<ConnectCta />} />
      ) : tab === "overview" ? (
        <Overview d={d} days={days} analyticsHref={qs("analytics")} />
      ) : tab === "analytics" ? (
        <Analytics d={d} days={days} ws={ws} workspaces={wss.map((w) => ({ id: w.id, name: w.name }))} />
      ) : (
        <Status d={d} />
      )}
    </>
  );
}

function kpis(d: Dashboard, days: number) {
  return [
    { label: "Views", value: compact(d.kpi.views), change: d.kpi.viewsChange, hint: `On posts published in the last ${days} days` },
    { label: "Posts published", value: compact(d.kpi.posts), change: d.kpi.postsChange, hint: "Across every active Page" },
    { label: "Avg views per post", value: compact(d.kpi.avgViews), hint: "Views over posts published" },
    { label: "Engagement", value: pct(d.kpi.engagement), hint: `${compact(d.kpi.interactions)} likes and comments over views` },
    { label: "Followers", value: compact(d.kpi.followers), hint: `On ${d.kpi.connectedPages} connected Pages` },
  ];
}

function Overview({ d, days, analyticsHref }: { d: Dashboard; days: number; analyticsHref: string }) {
  const top = d.topPosts.slice(0, 3);
  const tw = d.topWorkspaces[0];
  const totalViews = d.topWorkspaces.reduce((a, w) => a + w.viewsInRange, 0);
  return (
    <div className="space-y-5">
      <KpiRow items={kpis(d, days)} />

      <div className="grid gap-5 lg:grid-cols-4">
        {top.length === 0 ? (
          <Card className="flex items-center justify-center p-8 text-center text-sm text-muted lg:col-span-3">
            No published posts in this period yet. Schedule videos in the Composer and they show up here, ranked by views.
          </Card>
        ) : (
          <div className="grid gap-5 sm:grid-cols-3 lg:col-span-3">
            {top.map((p, i) => <TopPostCard key={p.id} p={p} rank={i + 1} />)}
          </div>
        )}
        <Card className="p-5">
          <div className="flex items-center gap-2 text-[13px] text-muted"><Trophy className="h-4 w-4 text-volt" /> Top workspace</div>
          {tw && tw.pages > 0 ? (
            <>
              <div className="mt-3 flex items-center gap-3">
                <Avatar name={tw.name} color={tw.color} className="h-8 w-8" />
                <div className="min-w-0 flex-1">
                  <Link href={`/workspaces/${tw.id}`} className="block truncate font-medium hover:underline">{tw.name}</Link>
                  <div className="text-xs text-subtle">{tw.pages} Pages{totalViews > 0 && <> · <span className="text-volt">{Math.round((tw.viewsInRange / totalViews) * 100)}% of views</span></>}</div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4">
                <div><div className="text-xs text-subtle">Views</div><div className="font-display text-xl font-bold">{compact(tw.viewsInRange)}</div></div>
                <div><div className="text-xs text-subtle">Posts</div><div className="font-display text-xl font-bold">{compact(tw.postsInRange)}</div></div>
              </div>
              <div className="mt-3 space-y-2 border-t border-border pt-3">
                {d.topWorkspaces.slice(1).map((w, i) => (
                  <div key={w.id} className="flex justify-between text-sm">
                    <span className="text-muted">#{i + 2} <Link href={`/workspaces/${w.id}`} className="text-fg hover:underline">{w.name}</Link></span>
                    <span className="tabular-nums text-muted">{compact(w.viewsInRange)}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="mt-3 text-sm text-muted">
              Group your Pages into <Link href="/workspaces" className="text-volt hover:underline">workspaces</Link> to compare clients and brands.
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Performance" subtitle={`Views per day in the last ${days} days, across every Page`}
            action={<Link href={analyticsHref} className="flex items-center gap-1 text-[13px] text-volt hover:underline">Open analytics <ArrowRight className="h-3.5 w-3.5" /></Link>} />
          <div className="px-5 pb-4 pt-5">
            <AreaChart data={d.series.map((s) => ({ label: dayLabel(s.day), value: s.views, extra: `${s.posts} posts` }))} />
          </div>
        </Card>
        <TodayCard d={d} />
      </div>
    </div>
  );
}

function TopPostCard({ p, rank }: { p: Dashboard["topPosts"][number]; rank: number }) {
  return (
    <Card className="flex gap-3 p-3">
      <div className="relative aspect-[9/16] w-24 shrink-0 overflow-hidden rounded-lg bg-bg-soft">
        {p.thumbUrl ? <img src={p.thumbUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-subtle"><PlatformIcon platform={p.platform} className="h-6 w-6 opacity-40" /></div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <Badge tone="neutral">#{rank}</Badge>
          {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="text-subtle hover:text-fg" title="Open on platform"><ExternalLink className="h-4 w-4" /></a>}
        </div>
        <div className="mt-2 flex items-center gap-1.5 truncate text-sm font-medium"><PlatformIcon platform={p.platform} className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{p.pageName}</span></div>
        {p.aiInfluencer && <AiTag size="sm" className="mt-1 self-start" />}
        <div className="mt-1 flex items-center gap-1 font-display text-xl font-bold">{compact(p.views ?? 0)} <Eye className="h-4 w-4 text-subtle" /></div>
        <div className="flex gap-3 text-xs text-muted">
          <span className="flex items-center gap-1"><Heart className="h-3 w-3" /> {compact(p.likes ?? 0)}</span>
          <span className="flex items-center gap-1"><MessageCircle className="h-3 w-3" /> {compact(p.comments ?? 0)}</span>
        </div>
        <div className="mt-auto truncate pt-2 text-xs text-subtle">{p.title} · {p.publishedAt ? timeAgo(p.publishedAt) : ""}</div>
      </div>
    </Card>
  );
}

function TodayCard({ d }: { d: Dashboard }) {
  const p = d.today.goal ? Math.min(1, d.today.posted / d.today.goal) : 0;
  return (
    <Card className="flex flex-col">
      <CardHeader title="Today" subtitle="Live posting, the last hour and what is left today."
        action={<Badge tone={d.today.liveNow ? "violet" : "neutral"}>{d.today.liveNow ? "Posting" : "Idle"}</Badge>} />
      <div className="px-5 pt-4">
        <div className="flex items-baseline justify-between text-sm text-muted">
          Posted today <span className="font-display text-2xl font-bold text-fg">{d.today.posted}<span className="text-base text-subtle"> / {d.today.goal}</span></span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"><div className="h-full rounded-full bg-volt" style={{ width: `${p * 100}%` }} /></div>
        <div className="mt-4 grid grid-cols-3 rounded-lg border border-border bg-bg-soft text-center text-[13px]">
          <div className="py-2 text-muted">Live now <span className="text-fg">{d.today.liveNow}</span></div>
          <div className="border-x border-border py-2 text-muted">Last hour <span className="text-fg">{d.today.lastHour}</span></div>
          <div className="py-2 text-muted">Left today <span className="text-fg">{d.today.upcomingToday}</span></div>
        </div>
      </div>
      <ul className="mt-3 flex-1 divide-y divide-border">
        {d.upcoming.slice(0, 6).map((u) => (
          <li key={u.id} className="flex items-center gap-3 px-5 py-2.5">
            <Avatar src={u.avatarUrl} name={u.pageName} className="h-7 w-7" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 truncate text-sm"><PlatformIcon platform={u.platform} className="h-3 w-3 shrink-0" /> <span className="truncate">{u.pageName}</span>{u.aiInfluencer && <AiTag size="sm" />}</div>
              <div className="truncate text-xs text-subtle">{new Date(u.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}, {timeUntil(u.at)} · {u.title}</div>
            </div>
          </li>
        ))}
        {d.upcoming.length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Nothing scheduled. <Link href="/composer" className="text-volt hover:underline">Schedule posts</Link></li>}
      </ul>
      <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-subtle">
        {d.upcoming.length} upcoming
        <Link href="/calendar" className="flex items-center gap-1 text-[13px] text-volt hover:underline">Open calendar <ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
    </Card>
  );
}

function Analytics({ d, days, ws, workspaces }: { d: Dashboard; days: number; ws: string; workspaces: Array<{ id: string; name: string }> }) {
  const wsViews = d.workspaces
    .map((w) => ({ ...w, views: d.series.reduce((a, s) => a + (s.byWorkspace[w.id] ?? 0), 0) }))
    .filter((w) => !ws || w.id === ws);
  const noneViews = d.series.reduce((a, s) => a + (s.byWorkspace.none ?? 0), 0);
  const maxPosts = Math.max(1, ...d.series.map((s) => s.posts));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <ParamSelect name="ws" value={ws} options={[{ value: "", label: "All workspaces" }, ...workspaces.map((w) => ({ value: w.id, label: w.name }))]} />
        <span className="text-xs text-subtle">
          {d.statsUpdatedAt ? `Stats from Meta updated ${timeAgo(d.statsUpdatedAt)}.` : "Views come from Meta once posts are published. Use Resync to pull them now."}
          {d.notUpdated.length > 0 && <span className="text-danger"> Could not read {d.notUpdated.join(", ")}: their numbers are old.</span>}
        </span>
      </div>
      <KpiRow items={kpis(d, days)} />
      <Card>
        <CardHeader title="Views over time" subtitle={`${d.kpi.views.toLocaleString("en-US")} views on posts published in the last ${days} days`} />
        <div className="px-5 pb-4 pt-5">
          <AreaChart height={260} data={d.series.map((s) => ({ label: dayLabel(s.day), value: s.views, extra: `${s.posts} posts` }))} />
        </div>
        {(wsViews.length > 0 || noneViews > 0) && (
          <div className="flex flex-wrap gap-2 border-t border-border px-5 py-3">
            {wsViews.map((w) => (
              <span key={w.id} className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: w.color }} /> {w.name} <span className="tabular-nums text-fg">{compact(w.views)}</span>
              </span>
            ))}
            {!ws && noneViews > 0 && <span className="rounded-md border border-border px-2 py-1 text-xs text-muted">No workspace <span className="tabular-nums text-fg">{compact(noneViews)}</span></span>}
          </div>
        )}
      </Card>
      <Card>
        <CardHeader title="Posts per day" subtitle="Published posts, every Page together" />
        <div className="flex h-40 items-stretch gap-1.5 px-5 pb-2 pt-5">
          {d.series.map((s) => (
            <div key={s.day} className="group flex flex-1 flex-col items-center justify-end gap-1" title={`${dayLabel(s.day)}: ${s.posts} posts`}>
              <span className="text-[11px] tabular-nums text-subtle opacity-0 group-hover:opacity-100">{s.posts}</span>
              <div className="w-full max-w-10 rounded-t bg-volt/70 group-hover:bg-volt" style={{ height: `${Math.max(2, (s.posts / maxPosts) * 100)}%` }} />
            </div>
          ))}
        </div>
        <div className="flex gap-1.5 px-5 pb-4">
          {d.series.map((s, i) => (
            <div key={s.day} className="flex-1 text-center text-[11px] text-subtle">{i % Math.ceil(d.series.length / 10) === 0 ? dayLabel(s.day) : ""}</div>
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="Top posts" subtitle={`Ranked by views, last ${days} days`} />
        {d.topPosts.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">No published posts in this period yet.</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 xl:grid-cols-6">
            {d.topPosts.map((p, i) => (
              <a key={p.id} href={p.url ?? undefined} target="_blank" rel="noreferrer" className="group">
                <div className="relative aspect-[9/16] overflow-hidden rounded-lg border border-border bg-bg-soft">
                  {p.thumbUrl ? <img src={p.thumbUrl} alt="" className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="flex h-full items-center justify-center"><PlatformIcon platform={p.platform} className="h-8 w-8 opacity-30" /></div>}
                  <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 text-[11px]">#{i + 1}</span>
                  <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/70 px-1.5 text-xs"><Eye className="h-3 w-3" /> {compact(p.views ?? 0)}</span>
                </div>
                <div className="mt-1.5 truncate text-xs text-muted group-hover:text-fg">{p.pageName}</div>
                {p.aiInfluencer && <AiTag size="sm" className="mt-1" />}
              </a>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Status({ d }: { d: Dashboard }) {
  const { disconnected, noContent, failed } = d.attention;
  if (!disconnected.length && !noContent.length && !failed.length) {
    return <EmptyState icon={<Layers className="h-5 w-5" />} title="All good" text="Every Page is connected and has posts scheduled." />;
  }
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <Card>
          <CardHeader title={<span className="flex items-center gap-2">Disconnected <Badge tone="danger">{disconnected.length}</Badge></span>} subtitle="Nothing posts to these until they are connected again." />
          <ul className="divide-y divide-border">
            {disconnected.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                <Avatar src={p.avatarUrl} name={p.name} className="h-8 w-8" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm"><PlatformIcon platform={p.platform} className="h-3.5 w-3.5" /> <Link href={`/pages/${p.id}`} className="truncate hover:underline">{p.name}</Link>{p.aiInfluencer && <AiTag size="sm" />}
                    {p.workspaceName && <span className="text-xs text-subtle">{p.workspaceName}</span>}</div>
                  <div className="text-xs text-muted">{p.attention}</div>
                </div>
                <ConnectCta label="Reconnect" variant="secondary" workspaceId={p.workspaceId ?? undefined} />
              </li>
            ))}
            {!disconnected.length && <li className="px-5 py-5 text-sm text-muted">Every Page is connected.</li>}
          </ul>
        </Card>
        <Card>
          <CardHeader title={<span className="flex items-center gap-2">Failed posts <Badge tone="warn">{failed.length}</Badge></span>} subtitle="Posts that could not be published in this period." />
          <ul className="divide-y divide-border">
            {failed.map((f) => (
              <li key={f.id} className="flex items-start gap-3 px-5 py-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{f.title} · <span className="text-muted">{f.pageName}</span></div>
                  {f.aiInfluencer && <AiTag size="sm" className="my-1" />}
                  <div className="line-clamp-2 text-xs text-subtle">{f.error}</div>
                </div>
                <LinkButton size="sm" variant="secondary" href="/posts?status=failed">Open</LinkButton>
              </li>
            ))}
            {!failed.length && <li className="px-5 py-5 text-sm text-muted">No failed posts.</li>}
          </ul>
        </Card>
      </div>
      <Card className="self-start">
        <CardHeader title={<span className="flex items-center gap-2">Running out of content <Badge tone="warn">{noContent.length}</Badge></span>} subtitle="Active Pages with nothing scheduled." />
        <ul className="divide-y divide-border">
          {noContent.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-5 py-3">
              <Avatar src={p.avatarUrl} name={p.name} className="h-8 w-8" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm"><PlatformIcon platform={p.platform} className="h-3.5 w-3.5" /> <Link href={`/pages/${p.id}`} className="truncate hover:underline">{p.name}</Link>{p.aiInfluencer && <AiTag size="sm" />}
                  {p.workspaceName && <span className="text-xs text-subtle">{p.workspaceName}</span>}</div>
                <div className="text-xs text-muted">{p.lastPostAt ? `Last post ${timeAgo(p.lastPostAt)}` : "No posts yet"} · goal {p.postsPerDay} a day</div>
              </div>
              <LinkButton size="sm" variant="secondary" href={`/composer?page=${p.id}`}>Schedule</LinkButton>
            </li>
          ))}
          {!noContent.length && <li className="px-5 py-5 text-sm text-muted">Every active Page has posts scheduled.</li>}
        </ul>
      </Card>
    </div>
  );
}

