import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Eye, Heart, MessageCircle } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { PlatformIcon } from "@/components/brand/platform-icons";
import { AreaChart } from "@/components/analytics/area-chart";
import { Avatar, GoalBar, KpiRow } from "@/components/analytics/bits";
import { ConnectCta, RefreshStatsButton } from "@/components/analytics/actions";
import { PageSettings } from "@/components/pages/page-settings";
import { ShopifyCard } from "@/components/pages/shopify-card";
import { dayKeys, pageStats } from "@/server/services/analytics";
import { getPage } from "@/server/services/pages";
import { listTemplates } from "@/server/services/templates";
import { listWorkspaces } from "@/server/services/workspaces";
import { calendar } from "@/server/services/posts";
import { localDayKey } from "@/lib/timezone";
import { compact, pct, timeAgo, nowMs } from "@/lib/utils";

export const metadata = { title: "Page" };

export default async function PageDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await getPage(id);
  if (!page) notFound();
  const days = 30;
  const [stats, templates, workspaces, items] = await Promise.all([
    pageStats({ days }),
    listTemplates(),
    listWorkspaces(),
    calendar(nowMs() - days * 86_400_000, nowMs() + 14 * 86_400_000, id),
  ]);
  const s = stats.find((p) => p.id === id)!;
  const keys = dayKeys(days, page.timezone);
  const published = items.filter((t) => t.target.status === "published" && t.target.publishedAt);
  const series = keys.map((k) => {
    const day = published.filter((t) => localDayKey(t.target.publishedAt!, page.timezone) === k);
    const [, m, d] = k.split("-").map(Number);
    return { label: `${d}/${m}`, value: day.reduce((a, t) => a + (t.target.views ?? 0), 0), extra: `${day.length} posts` };
  });
  const recent = [...items].sort((a, b) => (b.target.publishedAt ?? b.target.scheduledAt ?? 0) - (a.target.publishedAt ?? a.target.scheduledAt ?? 0)).slice(0, 15);
  const interactions = s.likesInRange + s.commentsInRange;

  return (
    <>
      <Link href="/pages" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" /> Pages</Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar src={page.avatarUrl} name={page.name} className="h-14 w-14 text-lg" />
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">{page.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              <PlatformIcon platform={page.platform} className="h-4 w-4" />
              {page.handle && <span>{page.handle}</span>}
              {s.workspaceName && <Link href={`/workspaces/${page.workspaceId}`} className="flex items-center gap-1.5 hover:text-fg"><span className="h-2 w-2 rounded-full" style={{ background: s.workspaceColor ?? undefined }} />{s.workspaceName}</Link>}
              {s.connected ? <Badge tone="ok">Connected</Badge> : <Badge tone={page.externalId ? "danger" : "neutral"}>{page.externalId ? "Reconnect needed" : "Not connected"}</Badge>}
              {!page.active && <Badge tone="neutral">Paused</Badge>}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <RefreshStatsButton />
          {!s.connected && (page.platform === "facebook" || page.platform === "instagram") && <ConnectCta label="Connect" workspaceId={page.workspaceId ?? undefined} />}
          <LinkButton size="sm" variant="primary" href={`/composer?page=${page.id}`}>Schedule post</LinkButton>
        </div>
      </div>

      <KpiRow items={[
        { label: "Posted today", value: <GoalBar done={s.postedToday} goal={s.goalToday} className="mt-2" />, hint: `${s.scheduledToday} more scheduled today` },
        { label: "Posts, 30 days", value: s.postsInRange, hint: `${(s.postsInRange / days).toFixed(1)} per day on average` },
        { label: "Views, 30 days", value: compact(s.viewsInRange), hint: `${compact(s.avgViews)} per post` },
        { label: "Engagement", value: pct(s.viewsInRange ? interactions / s.viewsInRange : null), hint: `${compact(s.likesInRange)} likes, ${compact(s.commentsInRange)} comments` },
        { label: "Followers", value: compact(s.followers), hint: page.statsAt ? `updated ${timeAgo(page.statsAt)}` : "after the first stats refresh" },
      ]} />

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Views per day" subtitle="Views on posts published each day, last 30 days" />
          <div className="px-5 pb-4 pt-5"><AreaChart data={series} /></div>
        </Card>
        <ShopifyCard pageId={page.id} domain={page.shopifyDomain} connected={s.shopifyConnected} />
      </div>

      <Card className="mt-5">
        <CardHeader title="Posts" subtitle="Published in the last 30 days and scheduled for the next 14" action={<Link href={`/calendar`} className="text-[13px] text-volt hover:underline">Calendar</Link>} />
        <ul className="divide-y divide-border">
          {recent.map((t) => (
            <li key={t.target.id} className="flex items-center gap-3 px-5 py-2.5">
              <div className="h-12 w-7 shrink-0 overflow-hidden rounded bg-bg-soft">
                {(t.renderThumbUrl ?? t.videoThumbUrl) && <img src={(t.renderThumbUrl ?? t.videoThumbUrl)!} alt="" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{t.postTitle}</div>
                <div className="text-xs text-subtle">
                  {new Date(t.target.publishedAt ?? t.target.scheduledAt ?? 0).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </div>
              </div>
              {t.target.status === "published" && (
                <div className="flex gap-3 text-xs tabular-nums text-muted">
                  <span className="flex items-center gap-1"><Eye className="h-3 w-3" />{compact(t.target.views ?? 0)}</span>
                  <span className="flex items-center gap-1"><Heart className="h-3 w-3" />{compact(t.target.likes ?? 0)}</span>
                  <span className="flex items-center gap-1"><MessageCircle className="h-3 w-3" />{compact(t.target.comments ?? 0)}</span>
                </div>
              )}
              <StatusBadge status={t.target.status} />
              {t.target.externalUrl && <a href={t.target.externalUrl} target="_blank" rel="noreferrer" className="text-subtle hover:text-fg"><ExternalLink className="h-4 w-4" /></a>}
            </li>
          ))}
          {recent.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">No posts yet. <Link href={`/composer?page=${page.id}`} className="text-volt hover:underline">Schedule the first one</Link></li>}
        </ul>
      </Card>

      <Card className="mt-5">
        <CardHeader title="Settings" subtitle="Name, workspace, posting goal and anti-spam spacing" />
        <div className="p-5">
          <PageSettings
            page={{ ...page, workspaceId: page.workspaceId ?? null }}
            connected={!!page.externalId}
            templates={templates.map((t) => ({ id: t.id, name: t.name }))}
            workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))}
          />
        </div>
      </Card>
    </>
  );
}
