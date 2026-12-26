"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, ExternalLink, Eye, Plus, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/form";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn, compact } from "@/lib/utils";

function usePatchPage(pageId: string) {
  const router = useRouter();
  const toast = useToast();
  return async (json: Record<string, unknown>, msg?: string) => {
    try {
      await api(`/api/pages/${pageId}`, { method: "PATCH", json });
      if (msg) toast(msg);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
}

/** Comutatoarele din antet: postare pornita si repurposing. */
export function PageToggles({ pageId, active, repurpose, autopilot }: { pageId: string; active: boolean; repurpose: boolean; /** null = contul are autopilotul AI Influencer, nu pe cel de produse. */ autopilot: boolean | null }) {
  const patch = usePatchPage(pageId);
  return (
    <div className="flex items-center gap-4 rounded-lg border border-border bg-card/70 px-3 py-1.5">
      <Switch checked={active} onChange={(v) => patch({ active: v }, v ? "Posting on" : "Posting paused")} label={<span className="text-[13px]">Posting</span>} />
      <span title="Every upload gets a fresh file: 0.2 to 1s trimmed at random plus tiny speed, zoom and color changes, so the platform sees a new video.">
        <Switch checked={repurpose} onChange={(v) => patch({ repurpose: v }, v ? "Repurposing on: each upload becomes a new video" : "Repurposing off")} label={<span className="text-[13px]">Repurpose</span>} />
      </span>
      {autopilot !== null && <span title="The page fills its own queue: it rotates the clips from its Content tab, Posts per day each day.">
        <Switch checked={autopilot} onChange={(v) => patch(v ? { autopilot: true, repurpose: true } : { autopilot: false }, v ? "Autopilot on: the page rotates its clips (Repurpose turned on too)" : "Autopilot off")} label={<span className="text-[13px]">Autopilot</span>} />
      </span>}
    </div>
  );
}

function CopyRow({ label, value, placeholder, onChange, mono = true }: { label: string; value: string; placeholder: string; onChange: (v: string) => void; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  const url = /^https?:\/\//.test(value) ? value : null;
  return (
    <Field label={label}>
      <div className="flex gap-1.5">
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cn("h-9 text-[13px]", mono && "font-mono")} />
        {url && <a href={url} target="_blank" rel="noreferrer" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-subtle hover:text-fg" aria-label="Open"><ExternalLink className="h-3.5 w-3.5" /></a>}
        <button type="button" aria-label="Copy" disabled={!value} onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1200); }}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-subtle hover:text-fg disabled:opacity-40">
          {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
    </Field>
  );
}

/** Profil si linkuri: bio, link din bio, link de profil, link de tracking pentru story. */
export function ProfileCard({ page }: { page: { id: string; bio: string | null; bioLink: string | null; profileUrl: string | null; storyLink: string | null } }) {
  const [d, setD] = useState({ bio: page.bio ?? "", bioLink: page.bioLink ?? "", profileUrl: page.profileUrl ?? "", storyLink: page.storyLink ?? "" });
  const [busy, setBusy] = useState(false);
  const patch = usePatchPage(page.id);
  const dirty = d.bio !== (page.bio ?? "") || d.bioLink !== (page.bioLink ?? "") || d.profileUrl !== (page.profileUrl ?? "") || d.storyLink !== (page.storyLink ?? "");
  return (
    <div className="space-y-3 p-5">
      <Field label="Bio" hint={`${d.bio.length}/150`}>
        <Textarea rows={3} value={d.bio} onChange={(e) => setD({ ...d, bio: e.target.value })} placeholder={"Bring the dreamy glow home ✨\nSmart curtain lights for cozy nights."} />
      </Field>
      <CopyRow label="Bio link" value={d.bioLink} placeholder="https://yourstore.com/" onChange={(bioLink) => setD({ ...d, bioLink })} />
      <CopyRow label="Profile" value={d.profileUrl} placeholder="https://instagram.com/yourpage" onChange={(profileUrl) => setD({ ...d, profileUrl })} />
      <CopyRow label="Story tracking link" value={d.storyLink} placeholder="No tracking link added" onChange={(storyLink) => setD({ ...d, storyLink })} />
      <div className="flex justify-end">
        <Button size="sm" variant="primary" disabled={!dirty || busy} onClick={async () => {
          setBusy(true);
          await patch({ bio: d.bio || null, bioLink: d.bioLink || null, profileUrl: d.profileUrl || null, storyLink: d.storyLink || null }, "Profile saved");
          setBusy(false);
        }}>Save</Button>
      </div>
    </div>
  );
}

export type QueueItem = { id: string; title: string; thumbUrl: string | null; at: number | null; status: string; renderStatus: string | null; caption: string };

/** Autopilot in tab-ul Queue: cate postari pe zi, cate clipuri se rotesc, ordinea urmatoare, Fill now. */
export function AutopilotCard({ page, status }: {
  page: { id: string; autopilot: boolean; active: boolean; postsPerDay: number; repurpose: boolean };
  status: { clips: number; queued: number; target: number; next: string[]; warmup: { day: number; days: number; today: number; full: number } | null };
}) {
  const patch = usePatchPage(page.id);
  const router = useRouter();
  const toast = useToast();
  const [perDay, setPerDay] = useState(page.postsPerDay);
  const [busy, setBusy] = useState(false);
  const fill = async () => {
    setBusy(true);
    try {
      const r = await api<{ added: number }>(`/api/pages/${page.id}/autopilot`, { method: "POST" });
      toast(r.added ? `${r.added} posts scheduled` : "The queue is already full");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={cn("mb-5 rounded-xl border p-4", page.autopilot ? "border-volt/40 bg-volt/5" : "border-border bg-card/70")}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Switch checked={page.autopilot} onChange={(v) => patch(v ? { autopilot: true, repurpose: true } : { autopilot: false }, v ? "Autopilot on" : "Autopilot off")}
          label={<span className="text-sm font-medium">Autopilot</span>} />
        <label className="flex items-center gap-2 text-[13px] text-muted">
          Posts per day
          <Input type="number" min={1} max={50} value={perDay} onChange={(e) => setPerDay(Number(e.target.value))} className="h-8 w-16 text-[13px]" />
          {perDay !== page.postsPerDay && perDay >= 1 && <Button size="sm" onClick={() => patch({ postsPerDay: perDay }, "Saved")}>Save</Button>}
        </label>
        <span className="text-[13px] text-muted"><b className="text-fg">{status.clips}</b> clips in rotation</span>
        <span className="text-[13px] text-muted"><b className="text-fg">{status.queued}</b>/{status.target} scheduled</span>
        {status.warmup ? (
          <span className="flex items-center gap-2 text-[13px] text-muted">
            <Badge tone="volt">Warm-up day {status.warmup.day}/{status.warmup.days}</Badge>
            <b className="text-fg">{status.warmup.today}</b> today
            <button type="button" className="text-xs text-subtle underline hover:text-fg" onClick={() => patch({ warmup: false }, "Warm-up skipped")}>Skip</button>
          </span>
        ) : page.autopilot ? (
          <button type="button" className="text-xs text-subtle underline hover:text-fg" onClick={() => patch({ warmup: true }, "Warm-up restarted")}>Warm up again</button>
        ) : null}
        <span className="flex-1" />
        {page.autopilot && <Button size="sm" variant="primary" disabled={busy || !status.clips || !page.active} onClick={fill}>Fill now</Button>}
      </div>
      <p className="mt-3 text-xs text-subtle">
        {!page.autopilot
          ? "Turn it on and the page posts by itself: it rotates the clips from its Content tab, the least recently used first, and keeps the next 2 days scheduled."
          : !status.clips
            ? "No clips to rotate yet. Add clips in the Content tab of this page."
            : `Rotates ${status.clips} clips, ${page.postsPerDay} a day, keeping the next 2 days scheduled (checked every 5 minutes by the worker on your Mac). Next up: ${status.next.join(", ")}.`}
        {status.warmup && ` New page warm-up: 1 post on day 1, 2 on day 2, 3 a day on days 3 to 6, then ${status.warmup.full} a day from day 7.`}
        {page.autopilot && !page.active && " Posting is paused, so nothing gets scheduled."}
        {page.autopilot && !page.repurpose && " Repurpose is off, so the same file gets posted again: turn it on at the top."}
      </p>
    </div>
  );
}

/** Coada Paginii: postarile programate, cu Post now si Cancel. */
export function QueueGrid({ items, timezone }: { items: QueueItem[]; timezone: string }) {
  const router = useRouter();
  const toast = useToast();
  const act = async (id: string, action: string, msg: string) => {
    try {
      await api(`/api/targets/${id}`, { method: "PATCH", json: { action } });
      toast(msg);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  if (!items.length) return <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">Nothing in the queue. Schedule posts from the Composer or let Claude do it.</div>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {items.map((t, i) => (
        <div key={t.id} className="overflow-hidden rounded-xl border border-border bg-card/70">
          <div className="relative aspect-[9/16] bg-bg-soft">
            {t.thumbUrl && <img src={t.thumbUrl} alt="" className="h-full w-full object-cover" />}
            <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] tabular-nums text-white/80">{String(i + 1).padStart(2, "0")}</span>
            <span className="absolute bottom-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] tabular-nums">
              {t.at ? new Date(t.at).toLocaleString("en-US", { timeZone: timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Draft"}
            </span>
          </div>
          <div className="space-y-2 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs text-muted" title={t.caption}>{t.title}</span>
              <StatusBadge status={t.status === "scheduled" ? (t.renderStatus === "done" ? "ready" : t.renderStatus === "error" ? "error" : "rendering") : t.status} />
            </div>
            {(t.status === "scheduled" || t.status === "failed" || t.status === "draft") && (
              <div className="flex gap-1.5">
                <Button size="sm" variant="primary" className="h-7 flex-1 text-xs" onClick={() => act(t.id, t.status === "failed" ? "retry" : "publish-now", "Posting now")}>
                  <Send className="h-3 w-3" /> {t.status === "failed" ? "Retry" : "Post now"}
                </Button>
                <Button size="sm" variant="ghost" className="h-7 px-2" aria-label="Cancel" onClick={() => act(t.id, "cancel", "Removed from the queue")}><X className="h-3.5 w-3.5" /></Button>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export type LinkedClip = { id: string; videoId: string; active: boolean; title: string; thumbUrl: string | null; posts: number; views: number; createdAt: number };
type Pickable = { id: string; title: string; thumbUrl: string | null };

/** Continutul alocat Paginii: pornit / oprit, scos, plus alocare din workspace. */
export function PageContentGrid({ pageId, clips, available }: { pageId: string; clips: LinkedClip[]; available: Pickable[] }) {
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<"active" | "paused" | "all">("active");
  const router = useRouter();
  const toast = useToast();
  const linked = new Set(clips.map((c) => c.videoId));
  const patch = async (json: Record<string, unknown>) => {
    await api(`/api/pages/${pageId}/content`, { method: "PATCH", json });
    router.refresh();
  };
  const shown = clips.filter((c) => status === "all" || (status === "active" ? c.active : !c.active));
  const free = available.filter((a) => !linked.has(a.id));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex gap-0.5 rounded-lg border border-border bg-bg-soft p-0.5 text-[13px]">
          {([["active", "Active", clips.filter((c) => c.active).length], ["paused", "Paused", clips.filter((c) => !c.active).length], ["all", "All", clips.length]] as const).map(([id, label, n]) => (
            <button key={id} onClick={() => setStatus(id)} className={cn("rounded-md px-3 py-1", status === id ? "bg-card-hover text-fg ring-1 ring-border-strong" : "text-muted hover:text-fg")}>
              {label} <span className="text-subtle">{n}</span>
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Button size="sm" variant="primary" onClick={() => setPicking((p) => !p)}><Plus className="h-4 w-4" /> Assign content</Button>
      </div>
      {picking && (
        <div className="mb-5 rounded-xl border border-volt/40 bg-card p-4">
          <div className="mb-2 text-[13px] font-medium">Pick clips from this workspace <span className="text-subtle">({sel.size} selected)</span>
            <button className="ml-3 text-xs text-volt hover:underline" onClick={() => setSel(new Set(free.map((c) => c.id)))}>Select all</button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {free.map((c) => {
              const on = sel.has(c.id);
              return (
                <button key={c.id} title={c.title} onClick={() => setSel((s) => { const n = new Set(s); if (on) n.delete(c.id); else n.add(c.id); return n; })}
                  className={cn("relative h-28 w-16 shrink-0 overflow-hidden rounded-lg border-2", on ? "border-volt" : "border-transparent opacity-70 hover:opacity-100")}>
                  {c.thumbUrl && <img src={c.thumbUrl} alt="" className="h-full w-full object-cover" />}
                  {on && <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded bg-volt text-[#0E0F14]"><Check className="h-3 w-3" /></span>}
                </button>
              );
            })}
            {free.length === 0 && <span className="text-xs text-subtle">Every clip of this workspace is already linked. Upload more in Content.</span>}
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setPicking(false)}>Cancel</Button>
            <Button size="sm" variant="primary" disabled={!sel.size} onClick={async () => {
              try {
                await api(`/api/pages/${pageId}/content`, { method: "POST", json: { videoIds: [...sel] } });
                toast(`${sel.size} clips linked`);
                setSel(new Set());
                setPicking(false);
                router.refresh();
              } catch (e) {
                toast((e as Error).message, "error");
              }
            }}>Link {sel.size || ""}</Button>
          </div>
        </div>
      )}
      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">No linked content. Press Assign content to pick clips from the workspace.</div>
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {shown.map((c) => (
            <div key={c.id} className={cn("overflow-hidden rounded-xl border bg-card/70", c.active ? "border-border" : "border-border opacity-60")}>
              <div className="relative aspect-[9/16] bg-bg-soft">
                {c.thumbUrl && <img src={c.thumbUrl} alt="" className="h-full w-full object-cover" />}
                <span className="absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px]">{new Date(c.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                <span className="absolute bottom-1.5 right-1.5"><Switch checked={c.active} onChange={(v) => patch({ id: c.id, active: v })} /></span>
              </div>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[11px] tabular-nums text-muted">
                <span className="flex items-center gap-1" title="Times posted on this page"><Send className="h-3 w-3" />{c.posts}</span>
                <span className="flex items-center gap-1" title="Views on this page"><Eye className="h-3 w-3" />{compact(c.views)}</span>
                <button aria-label="Unlink" onClick={() => patch({ id: c.id, remove: true })} className="text-subtle hover:text-danger"><Trash2 className="h-3 w-3" /></button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
