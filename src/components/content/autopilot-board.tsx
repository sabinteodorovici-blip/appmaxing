"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Repeat2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Switch } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export type BoardPage = { id: string; name: string; platform: string; active: boolean; autopilot: boolean; postsPerDay: number; clips: number; queued: number };
export type BoardClip = { id: string; title: string; thumbUrl: string | null; pageIds: string[] };

/**
 * Autopilot pe workspace: alegi Paginile (doar cele din workspace), cate postari pe zi si clipurile.
 * "Start autopilot" pune clipurile in rotatie pe fiecare Pagina aleasa si porneste autopilotul.
 */
export function AutopilotBoard({ workspaceName, pages, clips }: { workspaceName: string; pages: BoardPage[]; clips: BoardClip[] }) {
  const router = useRouter();
  const toast = useToast();
  const [selPages, setSelPages] = useState<Set<string>>(new Set());
  const [selClips, setSelClips] = useState<Set<string>>(new Set());
  const [perDay, setPerDay] = useState(4);
  const [busy, setBusy] = useState(false);

  const flip = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };

  const patchPage = (id: string, json: Record<string, unknown>) => api(`/api/pages/${id}`, { method: "PATCH", json });

  const start = async () => {
    setBusy(true);
    try {
      const pageIds = [...selPages];
      if (selClips.size) await api("/api/content/media", { method: "POST", json: { videoIds: [...selClips], pageIds } });
      for (const id of pageIds) await patchPage(id, { autopilot: true, repurpose: true, postsPerDay: perDay });
      let added = 0;
      for (const id of pageIds) {
        try {
          const r = await api<{ added: number }>(`/api/pages/${id}/autopilot`, { method: "POST" });
          added += r.added ?? 0;
        } catch {
          /* Pagina fara clipuri sau oprita: o sare, restul merg */
        }
      }
      toast(`Autopilot on for ${pageIds.length} page${pageIds.length === 1 ? "" : "s"}, ${perDay}/day. ${added} posts scheduled.`);
      setSelPages(new Set());
      setSelClips(new Set());
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const toggleAutopilot = async (p: BoardPage, v: boolean) => {
    try {
      await patchPage(p.id, v ? { autopilot: true, repurpose: true } : { autopilot: false });
      toast(v ? `Autopilot on: ${p.name}` : `Autopilot off: ${p.name}`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const savePerDay = async (p: BoardPage, n: number) => {
    if (!n || n === p.postsPerDay) return;
    try {
      await patchPage(p.id, { postsPerDay: n });
      toast(`${p.name}: ${n} posts a day`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  if (!pages.length) {
    return <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">No pages in {workspaceName}. Move pages into this workspace first.</div>;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card/70 p-4">
        <div className="mb-3 text-sm font-medium">1. Pick the pages <span className="ml-1 text-xs font-normal text-subtle">only pages of {workspaceName}</span></div>
        <div className="flex flex-wrap gap-2">
          {pages.map((p) => (
            <button key={p.id} type="button" onClick={() => setSelPages(flip(selPages, p.id))}
              className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px]", selPages.has(p.id) ? "border-volt bg-volt/10 text-fg" : "border-border text-muted hover:text-fg")}>
              {selPages.has(p.id) && <Check className="h-3.5 w-3.5 text-volt" />}{p.name}
            </button>
          ))}
          <button type="button" className="px-2 text-xs text-subtle hover:text-fg" onClick={() => setSelPages(selPages.size === pages.length ? new Set() : new Set(pages.map((p) => p.id)))}>
            {selPages.size === pages.length ? "None" : "All"}
          </button>
        </div>

        <div className="mb-3 mt-5 flex items-center gap-3 text-sm font-medium">
          2. Posts per day
          <Input type="number" min={1} max={50} value={perDay} onChange={(e) => setPerDay(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className="h-8 w-20 text-[13px]" />
        </div>

        <div className="mb-3 mt-5 text-sm font-medium">3. Pick the clips to rotate <span className="ml-1 text-xs font-normal text-subtle">{selClips.size} selected · clips already in rotation stay</span></div>
        {clips.length === 0 ? (
          <div className="text-xs text-muted">No ready clips in this workspace yet.</div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
            {clips.map((c) => {
              const on = selClips.has(c.id);
              return (
                <button key={c.id} type="button" onClick={() => setSelClips(flip(selClips, c.id))}
                  className={cn("overflow-hidden rounded-lg border text-left", on ? "border-volt ring-1 ring-volt" : "border-border")}>
                  <div className="relative aspect-[9/16] bg-bg-soft">
                    {c.thumbUrl && <img src={c.thumbUrl} alt="" className="h-full w-full object-cover" />}
                    {on && <span className="absolute right-1.5 top-1.5 rounded-full bg-volt p-0.5"><Check className="h-3 w-3 text-[#0E0F14]" /></span>}
                    {c.pageIds.length > 0 && <span className="absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1 py-0.5 text-[10px]">on {c.pageIds.length} page{c.pageIds.length === 1 ? "" : "s"}</span>}
                  </div>
                  <div className="truncate px-1.5 py-1 text-[11px] text-muted">{c.title}</div>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-5 flex items-center gap-3">
          <Button variant="primary" disabled={busy || !selPages.size} onClick={start}><Repeat2 className="h-4 w-4" /> Start autopilot</Button>
          <span className="text-xs text-subtle">
            {selPages.size
              ? `${selPages.size} page${selPages.size === 1 ? "" : "s"} will post ${perDay} a day, rotating ${selClips.size ? `these ${selClips.size} clips` : "their current clips"} (least recently used first). Repurpose turns on so each post is a fresh file.`
              : "Pick at least one page."}
          </span>
        </div>
      </section>

      <section>
        <div className="mb-3 text-sm font-medium">Pages in {workspaceName}</div>
        <div className="overflow-hidden rounded-xl border border-border">
          <table className="w-full text-[13px]">
            <thead className="bg-bg-soft text-left text-xs text-subtle">
              <tr><th className="px-3 py-2">Page</th><th className="px-3 py-2">Autopilot</th><th className="px-3 py-2">Posts per day</th><th className="px-3 py-2">Clips in rotation</th><th className="px-3 py-2">Scheduled</th></tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id} className="border-t border-border">
                  <td className="px-3 py-2.5">
                    <Link href={`/pages/${p.id}?tab=queue`} className="hover:text-volt">{p.name}</Link>
                    {!p.active && <Badge tone="warn" className="ml-2">paused</Badge>}
                  </td>
                  <td className="px-3 py-2.5"><Switch checked={p.autopilot} onChange={(v) => toggleAutopilot(p, v)} /></td>
                  <td className="px-3 py-2.5">
                    <Input type="number" min={1} max={50} defaultValue={p.postsPerDay} key={p.postsPerDay}
                      onBlur={(e) => savePerDay(p, Number(e.target.value))} className="h-8 w-20 text-[13px]" />
                  </td>
                  <td className="px-3 py-2.5"><Link href={`/pages/${p.id}?tab=content`} className="hover:text-volt">{p.clips}</Link></td>
                  <td className="px-3 py-2.5 tabular-nums">{p.queued}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-subtle">With Autopilot on, the worker on your Mac checks every 5 minutes and keeps the next 2 days scheduled. Remove a clip from a page in its Content tab.</p>
      </section>
    </div>
  );
}
