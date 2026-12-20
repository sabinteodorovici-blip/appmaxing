import Link from "next/link";
import { Suspense } from "react";
import { Eye, Film, LayoutGrid, Link2, Package, Rows3, Layers } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { LinkTabs } from "@/components/analytics/bits";
import { ParamSelect } from "@/components/analytics/actions";
import { TextItemsTable } from "@/components/content/text-items";
import { ContentOverlays } from "@/components/content/content-overlays";
import { AutopilotBoard } from "@/components/content/autopilot-board";
import { autopilotOverview, rotationPairs } from "@/server/services/autopilot";
import { contentSummary, listDescriptions, listOverlays } from "@/server/services/content";
import { listWorkspaces } from "@/server/services/workspaces";
import { listPages } from "@/server/services/pages";
import { Badge } from "@/components/ui/badge";
import { Uploader } from "@/components/library/uploader";
import { LibraryFilters } from "@/components/library/filters";
import { AutoRefresh } from "@/components/library/auto-refresh";
import { VideoGrid, type GridVideo } from "@/components/library/video-grid";
import { allTags, listVideos, type VideoFilter } from "@/server/services/videos";
import { productOptions } from "@/server/services/products";
import { fileUrl } from "@/server/config";
import { cn, compact } from "@/lib/utils";

export const metadata = { title: "Content" };

type Tab = "media" | "overlays" | "descriptions" | "autopilot";

export default async function ContentPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const workspaces = await listWorkspaces();
  // Workspace ales: ?ws=<id>, "all" sau "none"; implicit primul workspace.
  const wsParam = sp.ws ?? (workspaces[0]?.id ?? "all");
  const ws = workspaces.find((w) => w.id === wsParam) ?? null;
  const tab: Tab = sp.tab === "overlays" || sp.tab === "descriptions" || sp.tab === "autopilot" ? sp.tab : "media";
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/library${p.size ? `?${p}` : ""}`;
  };
  const wsSelect = (
    <ParamSelect name="ws" value={wsParam} className="h-9 w-auto min-w-48 text-[13px]"
      options={[
        ...workspaces.map((w) => ({ value: w.id, label: w.name })),
        { value: "all", label: "All workspaces" },
        { value: "none", label: "No workspace" },
      ]} />
  );
  const tabs = (
    <LinkTabs active={tab} tabs={[
      { id: "media", label: "Media", href: href({ tab: undefined }) },
      { id: "overlays", label: "Text overlays", href: href({ tab: "overlays" }) },
      { id: "descriptions", label: "Post descriptions", href: href({ tab: "descriptions" }) },
      { id: "autopilot", label: "Autopilot", href: href({ tab: "autopilot" }) },
    ]} />
  );
  const wsPages = ws ? await listPages(false, ws.id) : [];
  const pageOpts = wsPages.map((p) => ({ id: p.id, name: p.name }));

  if (tab !== "media") {
    const sub = sp.sub === "content" ? "content" : "account";
    const needWs = (
      <EmptyState icon={<Layers className="h-5 w-5" />} title="Pick a workspace"
        text={workspaces.length ? "Text overlays, post descriptions and autopilot belong to a workspace. Choose one in the top right." : "Create a workspace first, then add its hooks and descriptions here."}
        action={workspaces.length ? undefined : <LinkButton href="/workspaces" variant="primary">Workspaces</LinkButton>} />
    );
    let body: React.ReactNode = needWs;
    if (ws && tab === "autopilot") {
      const ids = wsPages.map((p) => p.id);
      const [stats, pairs, clips] = await Promise.all([autopilotOverview(ids), rotationPairs(ids), listVideos({ workspaceId: ws.id })]);
      body = (
        <AutopilotBoard workspaceName={ws.name}
          pages={wsPages.map((p) => ({ id: p.id, name: p.name, platform: p.platform, active: p.active, autopilot: p.autopilot, postsPerDay: p.postsPerDay, clips: stats[p.id]?.clips ?? 0, queued: stats[p.id]?.queued ?? 0 }))}
          clips={clips.filter((v) => v.status === "ready").map((v) => ({ id: v.id, title: v.title, thumbUrl: fileUrl(v.thumbPath), pageIds: pairs.filter((x) => x.videoId === v.id).map((x) => x.pageId) }))} />
      );
    } else if (ws && tab === "descriptions") {
      const items = await listDescriptions({ workspaceId: ws.id });
      body = <TextItemsTable kind="description" workspaceId={ws.id} pages={pageOpts} items={items} />;
    } else if (ws && sub === "account") {
      const items = await listOverlays({ workspaceId: ws.id, kind: "account" });
      body = <TextItemsTable kind="overlay" workspaceId={ws.id} pages={pageOpts} items={items} />;
    } else if (ws) {
      const [clips, ovs] = await Promise.all([listVideos({ workspaceId: ws.id }), listOverlays({ workspaceId: ws.id, kind: "content" })]);
      body = (
        <ContentOverlays workspaceId={ws.id} clips={clips.map((v) => ({
          id: v.id, title: v.title, thumbUrl: fileUrl(v.thumbPath),
          overlays: ovs.filter((o) => o.videoId === v.id).map((o) => ({ id: o.id, text: o.text })),
        }))} />
      );
    }
    return (
      <>
        <PageHeader title="Content"
          subtitle={tab === "overlays" ? "Hooks drawn over the videos: for the workspace's pages or pinned to one clip." : tab === "autopilot" ? "Pages that post by themselves: pick pages, posts per day and the clips they rotate." : "Post descriptions (captions) picked for each page when you schedule without writing one."}
          action={wsSelect} />
        {tabs}
        {tab === "overlays" && ws && (
          <div className="mb-4 inline-flex gap-0.5 rounded-lg border border-border bg-bg-soft p-0.5 text-[13px]">
            <Link href={href({ sub: undefined })} scroll={false} className={cn("rounded-md px-3 py-1.5", sub === "account" ? "bg-card-hover text-fg ring-1 ring-border-strong" : "text-muted hover:text-fg")}>Account overlays</Link>
            <Link href={href({ sub: "content" })} scroll={false} className={cn("rounded-md px-3 py-1.5", sub === "content" ? "bg-card-hover text-fg ring-1 ring-border-strong" : "text-muted hover:text-fg")}>Content overlays</Link>
          </div>
        )}
        {tab === "overlays" && ws && (
          <p className="mb-4 text-xs text-subtle">
            {sub === "account"
              ? "Each upload picks one of these as the hook for the page (none selected on an overlay = all pages of the workspace). Clips with content overlays use those instead."
              : "Overlays pinned to a clip win over the account overlays for that clip."}
          </p>
        )}
        {body}
      </>
    );
  }

  const filter: VideoFilter = {
    q: sp.q, productId: sp.productId, source: sp.source, tag: sp.tag, status: sp.status as VideoFilter["status"],
    workspaceId: wsParam === "all" ? undefined : wsParam,
  };
  const byProduct = sp.view === "products";
  const [videos, products, tags, summary] = await Promise.all([
    listVideos(filter), productOptions(), allTags(),
    wsParam === "all" ? Promise.resolve(null) : contentSummary(ws?.id ?? null),
  ]);
  const productName = new Map(products.map((p) => [p.id, p.name]));
  const busy = videos.some((v) => v.status === "importing");
  const grid: GridVideo[] = videos.map((v) => ({
    id: v.id,
    title: v.title,
    status: v.status,
    thumbUrl: fileUrl(v.thumbPath),
    durationMs: v.durationMs,
    productId: v.productId,
    productName: v.productId ? productName.get(v.productId) : null,
    hasTranscript: v.hasTranscript,
    editCount: v.editCount,
    renderCount: v.renderCount,
    width: v.width,
    height: v.height,
    tags: v.tags,
  }));

  const groups = new Map<string, GridVideo[]>();
  if (byProduct) {
    for (const v of grid) {
      const k = v.productId ?? "";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(v);
    }
  }
  const viewHref = (view?: string) => href({ view });

  return (
    <>
      <AutoRefresh active={busy} />
      <PageHeader
        title="Content"
        subtitle="Source videos the pages post and repurpose, grouped by workspace."
        action={
          <div className="flex flex-wrap items-center gap-2">
          {wsSelect}
          <div className="flex rounded-lg border border-border bg-card p-0.5">
            <Link href={viewHref()} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px]", !byProduct ? "bg-card-hover text-fg" : "text-muted hover:text-fg")}><LayoutGrid className="h-3.5 w-3.5" /> Grid</Link>
            <Link href={viewHref("products")} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px]", byProduct ? "bg-card-hover text-fg" : "text-muted hover:text-fg")}><Rows3 className="h-3.5 w-3.5" /> By product</Link>
          </div>
          </div>
        }
      />
      {tabs}
      <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
        <span className="flex items-center gap-1.5"><Film className="h-4 w-4 text-subtle" /><b className="text-fg">{videos.length}</b> items</span>
        {summary && <span className="flex items-center gap-1.5"><Link2 className="h-4 w-4 text-subtle" /><b className="text-fg">{summary.assigned}</b> assigned to pages</span>}
        {summary && <span className="flex items-center gap-1.5"><Eye className="h-4 w-4 text-subtle" /><b className="text-fg">{compact(summary.views)}</b> views</span>}
        {ws && <span className="text-xs text-subtle">Workspace {ws.name}</span>}
      </div>
      <Uploader products={products} workspaceId={ws?.id ?? null} workspaceName={ws?.name ?? null} />
      <div className="mb-4 mt-8">
        <Suspense>
          <LibraryFilters products={products} tags={tags} />
        </Suspense>
      </div>
      {videos.length === 0 ? (
        <EmptyState icon={<Film className="h-5 w-5" />} title="No videos found" text="Import clips or change the filters." />
      ) : byProduct ? (
        <div className="space-y-10">
          {[...groups.entries()]
            .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : (productName.get(a) ?? "").localeCompare(productName.get(b) ?? "")))
            .map(([pid, vids]) => (
              <section key={pid || "none"}>
                <div className="mb-3 flex items-center gap-2">
                  <Package className="h-4 w-4 text-subtle" />
                  {pid ? (
                    <Link href={`/products/${pid}`} className="font-display text-[15px] font-semibold hover:text-volt">{productName.get(pid)}</Link>
                  ) : (
                    <span className="font-display text-[15px] font-semibold text-muted">No product</span>
                  )}
                  <Badge>{vids.length}</Badge>
                </div>
                <VideoGrid videos={vids} products={products} workspaces={workspaces} pages={pageOpts} />
              </section>
            ))}
        </div>
      ) : (
        <VideoGrid videos={grid} products={products} workspaces={workspaces} pages={pageOpts} />
      )}
    </>
  );
}
