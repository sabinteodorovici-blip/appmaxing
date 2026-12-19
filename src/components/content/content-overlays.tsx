"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Search, Type, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Clip = { id: string; title: string; thumbUrl: string | null; overlays: Array<{ id: string; text: string }> };

/** Content overlays: texte fixate pe un clip (au prioritate fata de cele de cont la randare). */
export function ContentOverlays({ clips, workspaceId }: { clips: Clip[]; workspaceId: string }) {
  const [q, setQ] = useState("");
  const [bulk, setBulk] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [raw, setRaw] = useState("");
  const [inline, setInline] = useState<Record<string, string>>({});
  const router = useRouter();
  const toast = useToast();

  const add = async (videoIds: string[], texts: string[]) => {
    if (!texts.length || !videoIds.length) return;
    try {
      await api("/api/content/overlays", { method: "POST", json: { workspaceId, videoIds, texts } });
      toast(`${texts.length} overlay${texts.length > 1 ? "s" : ""} added to ${videoIds.length} clip${videoIds.length > 1 ? "s" : ""}`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const shown = clips.filter((c) => !q.trim() || c.title.toLowerCase().includes(q.toLowerCase()) || c.overlays.some((o) => o.text.toLowerCase().includes(q.toLowerCase())));
  const assigned = clips.filter((c) => c.overlays.length).length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card/70 px-4 py-3">
        <Type className="h-4 w-4 text-subtle" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">Assign text overlays to content</div>
          <div className="text-xs text-muted">Pick clips, then write overlay text for all of them at once or one clip at a time. These texts are used only on that clip, before the account overlays.</div>
        </div>
        <Button size="sm" variant="primary" onClick={() => setBulk((b) => !b)}><Plus className="h-4 w-4" /> Assign text overlays to content</Button>
      </div>
      {bulk && (
        <div className="mb-5 rounded-xl border border-volt/40 bg-card p-4">
          <div className="mb-2 text-[13px] font-medium">1. Pick clips <span className="text-subtle">({sel.size} selected)</span>
            <button className="ml-3 text-xs text-volt hover:underline" onClick={() => setSel(new Set(clips.map((c) => c.id)))}>Select all</button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {clips.map((c) => {
              const on = sel.has(c.id);
              return (
                <button key={c.id} onClick={() => setSel((s) => { const n = new Set(s); if (on) n.delete(c.id); else n.add(c.id); return n; })}
                  className={cn("relative h-28 w-16 shrink-0 overflow-hidden rounded-lg border-2", on ? "border-volt" : "border-transparent opacity-70 hover:opacity-100")}>
                  {c.thumbUrl && <img src={c.thumbUrl} alt={c.title} className="h-full w-full object-cover" />}
                  {on && <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded bg-volt text-[#0E0F14]"><Check className="h-3 w-3" /></span>}
                </button>
              );
            })}
          </div>
          <div className="mb-2 mt-3 text-[13px] font-medium">2. Overlay text <span className="text-subtle">(one per line, {lines.length})</span></div>
          <Textarea rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={"POV: you booked economy but slept like first class\nI will never fly without this again"} />
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setBulk(false)}>Cancel</Button>
            <Button size="sm" variant="primary" disabled={!sel.size || !lines.length} onClick={async () => { await add([...sel], lines); setRaw(""); setSel(new Set()); setBulk(false); }}>
              Add to {sel.size} clip{sel.size === 1 ? "" : "s"}
            </Button>
          </div>
        </div>
      )}
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="text-xs text-subtle">Clips with overlays · {assigned} of {clips.length}</div>
        <div className="relative w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search overlays..." className="h-9 pl-9 text-[13px]" />
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {shown.map((c) => (
          <div key={c.id} className="flex overflow-hidden rounded-xl border border-border bg-card/70">
            <div className="h-36 w-20 shrink-0 bg-bg-soft">{c.thumbUrl && <img src={c.thumbUrl} alt="" className="h-full w-full object-cover" />}</div>
            <div className="min-w-0 flex-1 p-3">
              <div className="mb-2 truncate text-sm font-medium">{c.title}</div>
              <div className="flex flex-wrap gap-1.5">
                {c.overlays.map((o) => (
                  <span key={o.id} className="inline-flex max-w-full items-center gap-1 rounded-md bg-bg-soft px-2 py-1 text-xs ring-1 ring-border">
                    <span className="truncate">{o.text}</span>
                    <button aria-label="Remove" onClick={async () => { await api(`/api/content/overlays/${o.id}`, { method: "DELETE" }); router.refresh(); }}
                      className="text-subtle hover:text-danger"><X className="h-3 w-3" /></button>
                  </span>
                ))}
                {c.overlays.length === 0 && <span className="text-xs text-subtle">No overlays. Account overlays are used for this clip.</span>}
              </div>
              <form className="mt-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); const t = (inline[c.id] ?? "").trim(); if (t) { await add([c.id], [t]); setInline((x) => ({ ...x, [c.id]: "" })); } }}>
                <Input value={inline[c.id] ?? ""} onChange={(e) => setInline((x) => ({ ...x, [c.id]: e.target.value }))} placeholder="Add overlay" className="h-8 text-[13px]" />
                <Button size="sm" disabled={!(inline[c.id] ?? "").trim()}><Plus className="h-3.5 w-3.5" /></Button>
              </form>
            </div>
          </div>
        ))}
        {shown.length === 0 && <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted lg:col-span-2">No clips in this workspace yet. Upload media or move clips here from the Media tab.</div>}
      </div>
    </>
  );
}
