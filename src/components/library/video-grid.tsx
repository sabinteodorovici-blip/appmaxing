"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Captions, Check, Rocket, Scissors, Tag, Trash2, X } from "lucide-react";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn, formatDuration } from "@/lib/utils";
import { splitList } from "@/lib/products";

export type GridVideo = {
  id: string;
  title: string;
  status: string;
  thumbUrl: string | null;
  durationMs: number | null;
  productId: string | null;
  productName?: string | null;
  hasTranscript?: boolean;
  editCount?: number;
  renderCount?: number;
  width?: number | null;
  height?: number | null;
  tags?: string[];
};

/**
 * Grila de videouri cu selectie multipla: legi mai multe clipuri de un produs, pui sau scoti
 * taguri, ori le stergi dintr-o data.
 */
type Opt = { id: string; name: string };

export function VideoGrid({ videos, products, compact = false, workspaces, pages }: {
  videos: GridVideo[]; products: Opt[]; compact?: boolean; workspaces?: Opt[]; pages?: Opt[];
}) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("");
  const [wsTarget, setWsTarget] = useState("");
  const [pageTarget, setPageTarget] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const selecting = sel.size > 0;

  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const run = async (json: Record<string, unknown>, msg: string, url = "/api/videos/bulk") => {
    setBusy(true);
    try {
      await api(url, { method: "POST", json: { videoIds: [...sel], ...json } });
      toast(msg);
      setSel(new Set());
      setTags("");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {selecting && (
        <div className="sticky top-3 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-volt/40 bg-card/95 p-3 shadow-lg backdrop-blur">
          <span className="mr-1 text-sm font-medium"><span className="text-volt">{sel.size}</span> selected</span>
          <Select value={target} onChange={(e) => setTarget(e.target.value)} className="h-8 w-48 text-[13px]">
            <option value="">Move to product...</option>
            <option value="__none">No product</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Button size="sm" variant="primary" disabled={!target || busy}
            onClick={() => run({ productId: target === "__none" ? null : target }, "Videos moved")}>Move</Button>
          {workspaces && (
            <>
              <span className="mx-1 h-5 w-px bg-border" />
              <Select value={wsTarget} onChange={(e) => setWsTarget(e.target.value)} className="h-8 w-48 text-[13px]">
                <option value="">Move to workspace...</option>
                <option value="__none">No workspace</option>
                {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </Select>
              <Button size="sm" disabled={!wsTarget || busy}
                onClick={() => run({ workspaceId: wsTarget === "__none" ? null : wsTarget }, "Moved to workspace", "/api/content/media")}>Move</Button>
            </>
          )}
          {pages && pages.length > 0 && (
            <>
              <Select value={pageTarget} onChange={(e) => setPageTarget(e.target.value)} className="h-8 w-48 text-[13px]">
                <option value="">Assign to page...</option>
                <option value="__all">All pages listed</option>
                {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Button size="sm" disabled={!pageTarget || busy}
                onClick={() => run({ pageIds: pageTarget === "__all" ? pages.map((p) => p.id) : [pageTarget] }, "Assigned to pages", "/api/content/media")}>Assign</Button>
            </>
          )}
          <span className="mx-1 h-5 w-px bg-border" />
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="tags, comma separated" className="h-8 w-52 text-[13px]" />
          <Button size="sm" disabled={!tags.trim() || busy} onClick={() => run({ addTags: splitList(tags) }, "Tags added")}><Tag className="h-3.5 w-3.5" /> Add</Button>
          <Button size="sm" variant="ghost" disabled={!tags.trim() || busy} onClick={() => run({ removeTags: splitList(tags) }, "Tags removed")}>Remove</Button>
          <span className="flex-1" />
          <Button size="sm" variant="ghost" onClick={() => setSel(new Set(videos.map((v) => v.id)))}>All</Button>
          <Button size="sm" variant="danger" disabled={busy} onClick={() => confirm(`Delete ${sel.size} videos with their edits and renders?`) && run({ delete: true }, "Videos deleted")}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
          <Button size="icon" variant="ghost" onClick={() => setSel(new Set())} aria-label="Clear selection"><X className="h-4 w-4" /></Button>
        </div>
      )}
      <div className={cn("grid gap-4", compact ? "grid-cols-3 gap-3 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6")}>
        {videos.map((v) => {
          const on = sel.has(v.id);
          return (
            <div key={v.id} className={cn("group relative rounded-xl border bg-card/70 p-2 transition hover:bg-card-hover", on ? "border-volt ring-1 ring-volt/50" : "border-border hover:border-border-strong")}>
              <button type="button" aria-label={on ? "Deselect" : "Select"} onClick={() => toggle(v.id)}
                className={cn("absolute left-3.5 top-3.5 z-10 flex h-5 w-5 items-center justify-center rounded-md border transition",
                  on ? "border-volt bg-volt text-[#0E0F14]" : "border-white/40 bg-black/50 text-transparent opacity-0 group-hover:opacity-100", selecting && "opacity-100")}>
                <Check className="h-3.5 w-3.5" />
              </button>
              <Link href={`/library/${v.id}`} onClick={(e) => { if (selecting) { e.preventDefault(); toggle(v.id); } }}>
                <div className="relative aspect-[9/16] overflow-hidden rounded-lg bg-bg-soft">
                  {v.thumbUrl ? (
                    <img src={v.thumbUrl} alt="" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-subtle">{v.status === "error" ? "Error" : "Processing..."}</div>
                  )}
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] tabular-nums">{formatDuration(v.durationMs)}</span>
                  {v.status !== "ready" && <span className="absolute right-1.5 top-1.5"><StatusBadge status={v.status} /></span>}
                </div>
                <div className="px-1 pb-1 pt-2">
                  <div className="truncate text-sm font-medium">{v.title}</div>
                  {!compact && <div className="mt-0.5 truncate text-xs text-subtle">{v.productName ?? "No product"}</div>}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {v.hasTranscript && <Badge tone="volt"><Captions className="h-3 w-3" />Text</Badge>}
                    {!!v.editCount && <Badge tone="violet"><Scissors className="h-3 w-3" />{v.editCount}</Badge>}
                    {!!v.renderCount && <Badge tone="ok"><Rocket className="h-3 w-3" />{v.renderCount}</Badge>}
                    {!compact && v.tags?.slice(0, 2).map((t) => <Badge key={t}>#{t}</Badge>)}
                  </div>
                </div>
              </Link>
            </div>
          );
        })}
      </div>
    </>
  );
}
