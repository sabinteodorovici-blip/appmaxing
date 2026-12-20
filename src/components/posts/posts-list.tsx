"use client";
import { useCallback, useEffect, useState } from "react";
import { Ban, CalendarClock, ChevronDown, Pencil, Send, Trash2 } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { Field, Input, Segmented, Textarea } from "@/components/ui/form";
import { PlatformBadge, StatusBadge } from "@/components/ui/badge";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { fmtDateTime, relativeIn, STATUS_COLOR, type PostDetail, type TargetRow } from "./common";
import { TargetPanel } from "./target-panel";

type Filter = "active" | "draft" | "done" | "all";
const FILTERS: Record<Filter, (s: string) => boolean> = {
  active: (s) => s === "scheduled",
  draft: (s) => s === "draft",
  done: (s) => ["done", "partial", "failed", "canceled"].includes(s),
  all: () => true,
};

function Summary({ targets }: { targets: TargetRow[] }) {
  const c = targets.reduce<Record<string, number>>((a, t) => ((a[t.target.status] = (a[t.target.status] ?? 0) + 1), a), {});
  const label: Record<string, string> = { scheduled: "scheduled", publishing: "publishing", published: "published", failed: "failed", canceled: "canceled", draft: "draft" };
  return (
    <div className="flex flex-wrap gap-1.5">
      {Object.entries(c).map(([s, n]) => (
        <span key={s} className={cn("rounded-md border px-1.5 py-0.5 text-[11px]", STATUS_COLOR[s])}>{n} {label[s] ?? s}</span>
      ))}
    </div>
  );
}

function PostCard({ d, highlight, onOpen, reload }: { d: PostDetail; highlight: boolean; onOpen: (r: TargetRow) => void; reload: () => void }) {
  const [expanded, setExpanded] = useState(highlight);
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState(d.post.caption);
  const [tags, setTags] = useState(d.post.hashtags.join(" "));
  const [comment, setComment] = useState(d.post.firstComment ?? "");
  const toast = useToast();
  const p = d.post;
  const next = d.targets.filter((t) => t.target.status === "scheduled" && t.target.scheduledAt).map((t) => t.target.scheduledAt!).sort((a, b) => a - b)[0];
  const last = d.targets.filter((t) => t.target.status === "scheduled" && t.target.scheduledAt).map((t) => t.target.scheduledAt!).sort((a, b) => b - a)[0];

  const call = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast(msg);
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <Card className={cn(highlight && "ring-1 ring-volt/50")}>
      <div className="flex items-start gap-4 p-4">
        <div className="aspect-[9/16] w-14 shrink-0 overflow-hidden rounded-md border border-border bg-bg-soft">
          {d.videoThumbUrl && <img src={d.videoThumbUrl} alt="" className="h-full w-full object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{p.title}</span>
            <StatusBadge status={p.status} />
          </div>
          <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs text-muted">{p.caption || "no caption"}</p>
          {p.hashtags.length > 0 && <p className="mt-1 truncate text-xs text-volt">{p.hashtags.join(" ")}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Summary targets={d.targets} />
            {next && <span suppressHydrationWarning className="text-xs text-subtle">urmatoarea {relativeIn(next)}{last && last !== next ? `, ultima ${fmtDateTime(last)}` : ""}</span>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {p.status === "draft" && (
            <Button size="sm" variant="primary" onClick={() => call(() => api(`/api/posts/${p.id}/schedule`, { method: "POST", json: { mode: "auto" } }), "Scheduled, spaced out from now")}>
              <CalendarClock className="h-3.5 w-3.5" /> Schedule
            </Button>
          )}
          <Button size="icon" variant="ghost" title="Edit text" onClick={() => { setEditing(!editing); setExpanded(true); }}><Pencil className="h-3.5 w-3.5" /></Button>
          {["scheduled", "draft"].includes(p.status) && (
            <Button size="icon" variant="ghost" title="Cancel everything not yet published" onClick={() => confirm("Cancel all unpublished schedules of this post?") && call(() => api(`/api/posts/${p.id}`, { method: "DELETE" }), "Canceled")}>
              <Ban className="h-3.5 w-3.5" />
            </Button>
          )}
          {p.status !== "scheduled" && (
            <Button size="icon" variant="ghost" title="Delete from history" onClick={() => confirm("Delete this post from history? Already published posts stay on the Pages.") && call(() => api(`/api/posts/${p.id}?hard=1`, { method: "DELETE" }), "Deleted")}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button size="icon" variant="ghost" onClick={() => setExpanded(!expanded)}><ChevronDown className={cn("h-4 w-4 transition", expanded && "rotate-180")} /></Button>
        </div>
      </div>

      {editing && (
        <div className="grid gap-3 border-t border-border p-4">
          <Field label="Caption (spintax)" hint="regenerated for unpublished Pages"><Textarea rows={4} value={caption} onChange={(e) => setCaption(e.target.value)} className="font-mono text-[13px]" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Hashtags"><Input value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
            <Field label="First comment"><Input value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button size="sm" variant="primary" onClick={() => call(async () => {
              await api(`/api/posts/${p.id}`, { method: "PATCH", json: { caption, hashtags: tags.split(/[\s,]+/).filter(Boolean), firstComment: comment || null } });
              setEditing(false);
            }, "Text updated")}>Save</Button>
          </div>
        </div>
      )}

      {expanded && (
        <div className="border-t border-border">
          <table className="w-full text-[13px]">
            <tbody className="divide-y divide-border">
              {d.targets.map((r) => (
                <tr key={r.target.id} className="cursor-pointer hover:bg-card-hover/50" onClick={() => onOpen({ ...r, postTitle: p.title, videoThumbUrl: d.videoThumbUrl })}>
                  <td className="px-4 py-2"><span className="mr-2">{r.pageName}</span><PlatformBadge platform={r.platform} /></td>
                  <td suppressHydrationWarning className="px-4 py-2 tabular-nums text-muted">{fmtDateTime(r.target.publishedAt ?? r.target.scheduledAt)}</td>
                  <td className="px-4 py-2"><StatusBadge status={r.target.status} /></td>
                  <td className="max-w-[320px] truncate px-4 py-2 text-xs text-subtle">
                    {r.target.error ?? (r.renderStatus && r.renderStatus !== "done" ? `render: ${r.renderStatus}` : r.target.caption.replace(/\s*\n+\s*/g, " "))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function PostsList({ initial, highlight }: { initial: PostDetail[]; highlight?: string }) {
  const [posts, setPosts] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<TargetRow | null>(null);
  const load = useCallback(async () => {
    try {
      setPosts(await api<PostDetail[]>("/api/posts?limit=200"));
    } catch {}
  }, []);
  useEffect(() => {
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  // Panoul se actualizeaza cu datele noi dupa o actiune.
  const openFresh = open ? posts.flatMap((p) => p.targets.map((t) => ({ ...t, postTitle: p.post.title, videoThumbUrl: p.videoThumbUrl }))).find((t) => t.target.id === open.target.id) ?? open : null;

  if (initial.length === 0 && posts.length === 0) {
    return (
      <EmptyState icon={<Send className="h-5 w-5" />} title="No posts yet" text="In the Composer you pick a video, the Pages and the text; AppMaxing spaces out the rest."
        action={<LinkButton href="/composer" variant="primary">Open Composer</LinkButton>} />
    );
  }
  const shown = posts.filter((p) => FILTERS[filter](p.post.status));
  return (
    <div className="space-y-3">
      <Segmented value={filter} onChange={setFilter} options={[
        { value: "all", label: `All ${posts.length}` },
        { value: "active", label: `Scheduled ${posts.filter((p) => FILTERS.active(p.post.status)).length}` },
        { value: "draft", label: `Draft ${posts.filter((p) => FILTERS.draft(p.post.status)).length}` },
        { value: "done", label: "History" },
      ]} />
      {shown.map((d) => <PostCard key={d.post.id} d={d} highlight={d.post.id === highlight} onOpen={setOpen} reload={load} />)}
      {shown.length === 0 && <p className="py-10 text-center text-sm text-subtle">Nothing here.</p>}
      {openFresh && <TargetPanel key={openFresh.target.id + openFresh.target.status + openFresh.target.scheduledAt} row={openFresh} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}
