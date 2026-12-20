"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarClock, Check, Film, Search, Send, Shuffle, Sparkles } from "lucide-react";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { Field, Input, Segmented, Textarea } from "@/components/ui/form";
import { Badge, PlatformBadge } from "@/components/ui/badge";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { spinCount, parseTags } from "@/lib/caption-variant";
import { cn } from "@/lib/utils";
import { fmtDateTime, fromLocalInput, pageLocalTime, toLocalInput } from "./common";

export type ComposerEdit = { id: string; name: string; videoTitle: string; thumbUrl: string | null; durationMs: number | null; doneRenders: number; workspaceId: string | null };
export type ComposerPage = { id: string; name: string; platform: string; active: boolean; postsPerDay: number; timezone: string; hashtags: string[]; workspaceId: string | null };

type Slot = {
  pageId: string; pageName: string; platform: string; timezone: string; at: number | null; caption: string;
  render: "ready" | "pending" | "new"; warnings: string[];
};
type Mode = "auto" | "manual" | "draft";

const RENDER_LABEL = { ready: ["ok", "render ready"], pending: ["violet", "rendering"], new: ["neutral", "will render"] } as const;

export function Composer({ edits, pages: allPages, workspaces, initialWorkspace, initialEditId, initialPages }: {
  edits: ComposerEdit[]; pages: ComposerPage[]; workspaces: { id: string; name: string }[];
  initialWorkspace?: string; initialEditId?: string; initialPages?: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [editId, setEditId] = useState(initialEditId && edits.some((e) => e.id === initialEditId) ? initialEditId : edits[0]?.id ?? "");
  const [q, setQ] = useState("");
  // Workspace-ul: din link, altfel al clipului ales. Se vad si se pot selecta doar Paginile lui.
  const wsOf = (eid: string) => edits.find((e) => e.id === eid)?.workspaceId ?? null;
  const [wsId, setWsId] = useState<string | null>(initialWorkspace ?? wsOf(editId) ?? workspaces[0]?.id ?? null);
  const pages = useMemo(() => (wsId ? allPages.filter((p) => p.workspaceId === wsId) : allPages), [allPages, wsId]);
  const activeIn = (ws: string | null) => allPages.filter((p) => p.active && (!ws || p.workspaceId === ws)).map((p) => p.id);
  const [selected, setSelected] = useState<string[]>(() => initialPages ?? activeIn(initialWorkspace ?? wsOf(editId) ?? workspaces[0]?.id ?? null));
  const pickWorkspace = (ws: string | null) => { setWsId(ws); setSelected(activeIn(ws)); };
  const pickEdit = (id: string) => {
    setEditId(id);
    const ws = wsOf(id);
    if (ws && ws !== wsId) pickWorkspace(ws);
  };
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [tags, setTags] = useState("");
  const [firstComment, setFirstComment] = useState("");
  const [mode, setMode] = useState<Mode>("auto");
  const [startAt, setStartAt] = useState(() => toLocalInput(Date.now() + 10 * 60_000));
  const [manual, setManual] = useState<Record<string, string>>({});
  const [rawSlots, setSlots] = useState<Slot[] | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [seed, setSeed] = useState(() => Math.random().toString(36).slice(2, 10));

  const slots = editId && selected.length ? rawSlots : null;
  const edit = edits.find((e) => e.id === editId);
  const filtered = useMemo(() => edits.filter((e) => `${e.name} ${e.videoTitle}`.toLowerCase().includes(q.toLowerCase())), [edits, q]);
  const variants = spinCount(caption);
  const hashtags = parseTags(tags);
  const pageTags = useMemo(() => [...new Set(pages.filter((p) => selected.includes(p.id)).flatMap((p) => p.hashtags))], [pages, selected]);

  const schedule = useMemo(() => {
    if (mode === "draft") return { mode: "draft" as const };
    if (mode === "manual") {
      const times: Record<string, number> = {};
      for (const [k, v] of Object.entries(manual)) {
        const t = fromLocalInput(v);
        if (t && selected.includes(k)) times[k] = t;
      }
      return { mode: "manual" as const, times };
    }
    return { mode: "auto" as const, startAt: fromLocalInput(startAt) ?? undefined };
  }, [mode, manual, startAt, selected]);

  const payload = useMemo(
    () => ({ editId, pageIds: selected, caption, hashtags, firstComment: firstComment || null, title: title || undefined, schedule, seed }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editId, selected, caption, tags, firstComment, title, schedule, seed],
  );

  // Previzualizare automata, cu debounce.
  const reqId = useRef(0);
  useEffect(() => {
    if (!editId || selected.length === 0) return;
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api<{ slots: Slot[] }>("/api/posts/preview", { method: "POST", json: payload });
        if (id !== reqId.current) return;
        setSlots(res.slots);
        setPreviewErr(null);
      } catch (e) {
        if (id === reqId.current) setPreviewErr((e as Error).message);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [payload, editId, selected.length]);

  const switchToManual = () => {
    // Pornim orele manuale de la propunerea automata.
    const m: Record<string, string> = {};
    slots?.forEach((s) => s.at && (m[s.pageId] = toLocalInput(s.at)));
    setManual(m);
    setMode("manual");
  };

  const submit = async () => {
    setSaving(true);
    try {
      const d = await api<{ post: { id: string } }>("/api/posts", { method: "POST", json: payload });
      toast(mode === "draft" ? "Draft saved" : `${selected.length} posts scheduled`);
      router.push(`/posts?highlight=${d.post.id}`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
      setSaving(false);
    }
  };

  if (edits.length === 0) {
    return (
      <EmptyState icon={<Film className="h-5 w-5" />} title="No edited videos yet"
        text="Import a clip into the Library, open it in the editor (hook, captions, logo), then come back here to schedule it."
        action={<LinkButton href="/library" variant="primary">Go to Library</LinkButton>} />
    );
  }
  if (allPages.length === 0) {
    return (
      <EmptyState icon={<CalendarClock className="h-5 w-5" />} title="Add your Pages first"
        text="The Composer spreads each video across your Pages, with a unique time and caption per Page."
        action={<LinkButton href="/pages" variant="primary">Add Pages</LinkButton>} />
    );
  }

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const warnCount = slots?.reduce((n, s) => n + s.warnings.length, 0) ?? 0;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-6">
        {/* 1. Video */}
        <Card>
          <CardHeader title="1 · Video" subtitle="The chosen edit; each Page gets its own unique variant (rendered automatically if missing)."
            action={
              <div className="relative w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-8 pl-8 text-[13px]" />
              </div>
            } />
          <div className="grid max-h-[340px] grid-cols-3 gap-3 overflow-y-auto p-5 sm:grid-cols-5 lg:grid-cols-6">
            {filtered.map((e) => (
              <button key={e.id} type="button" onClick={() => pickEdit(e.id)} className="group text-left">
                <div className={cn("relative aspect-[9/16] overflow-hidden rounded-lg border bg-bg-soft transition",
                  e.id === editId ? "border-volt ring-2 ring-volt/40" : "border-border group-hover:border-border-strong")}>
                  {e.thumbUrl && <img src={e.thumbUrl} alt="" className="h-full w-full object-cover" />}
                  {e.id === editId && <span className="absolute right-1 top-1 rounded-full bg-volt p-0.5 text-[#0E0F14]"><Check className="h-3 w-3" /></span>}
                  {e.doneRenders > 0 && <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px]">{e.doneRenders} renders</span>}
                </div>
                <div className={cn("mt-1.5 truncate text-xs", e.id === editId ? "text-fg" : "text-muted")}>{e.name}</div>
              </button>
            ))}
          </div>
        </Card>

        {/* 2. Pages */}
        <Card>
          <CardHeader title="2 · Pages" subtitle={`${selected.length} of ${pages.length} selected`}
            action={
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setSelected(pages.filter((p) => p.active).map((p) => p.id))}>All active</Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected([])}>None</Button>
              </div>
            } />
          {workspaces.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-5 py-3">
              <span className="mr-1 text-xs text-subtle">Workspace</span>
              {workspaces.map((w) => (
                <button key={w.id} type="button" onClick={() => pickWorkspace(w.id)}
                  className={cn("rounded-md px-2.5 py-1 text-[12px] transition", wsId === w.id ? "bg-volt/15 text-fg ring-1 ring-volt/40" : "text-muted hover:text-fg")}>
                  {w.name}
                </button>
              ))}
              <button type="button" onClick={() => pickWorkspace(null)}
                className={cn("rounded-md px-2.5 py-1 text-[12px] transition", wsId === null ? "bg-volt/15 text-fg ring-1 ring-volt/40" : "text-subtle hover:text-fg")}>
                All Pages
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-2 p-5">
            {pages.length === 0 && <span className="text-xs text-subtle">No Pages in this workspace.</span>}
            {pages.map((p) => {
              const on = selected.includes(p.id);
              return (
                <button key={p.id} type="button" onClick={() => toggle(p.id)}
                  className={cn("flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px] transition",
                    on ? "border-volt/50 bg-volt/10 text-fg" : "border-border bg-bg-soft text-muted hover:text-fg", !p.active && "opacity-50")}>
                  <span className={cn("h-2 w-2 rounded-full", on ? "bg-volt" : "bg-border-strong")} />
                  {p.name}
                  <span className="text-[11px] text-subtle">{p.postsPerDay}/day</span>
                </button>
              );
            })}
          </div>
        </Card>

        {/* 3. Text */}
        <Card>
          <CardHeader title="3 · Text" subtitle="Spintax: {option 1|option 2}. {{page}} = the Page name. Each Page gets a different combination." />
          <div className="grid gap-4 p-5">
            <Field label="Caption" hint={!caption.trim() ? "empty = each Page gets a Post description from its workspace" : variants > 1 ? `${variants.toLocaleString("en-GB")} combinations` : "no variation: add {a|b}"}>
              <Textarea rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} className="font-mono text-[13px]"
                placeholder={"Leave empty to use the workspace's Post descriptions (CTA, emoji), one per Page.\nOr write your own: {Wait for it|You need to see this} 👀"} />
            </Field>
            {caption.trim() !== "" && variants < selected.length && (
              <p className="-mt-2 flex items-center gap-1.5 text-xs text-warn">
                <AlertTriangle className="h-3.5 w-3.5" /> You have {selected.length} Pages but only {variants} text combinations; some Pages will differ only by hashtags.
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Hashtags" hint={`${hashtags.length} extra · plus the Page's own (${pageTags.length})`}>
                <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder={pageTags.length ? `Page's own: ${pageTags.join(" ")}` : "#gadgets #tiktokmademebuyit #deals"} />
              </Field>
              <Field label="Internal title" hint="optional">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={edit?.name ?? ""} />
              </Field>
            </div>
            <Field label="First comment" hint="optional, e.g. the product link">
              <Input value={firstComment} onChange={(e) => setFirstComment(e.target.value)} placeholder="Get it here: https://..." />
            </Field>
          </div>
        </Card>

        {/* 4. Cand */}
        <Card>
          <CardHeader title="4 · When" subtitle="Auto spacing respects each Page's active hours, daily limit and gaps." />
          <div className="space-y-4 p-5">
            <Segmented value={mode} onChange={(m) => (m === "manual" ? switchToManual() : setMode(m))}
              options={[{ value: "auto", label: "Auto spaced" }, { value: "manual", label: "Manual times" }, { value: "draft", label: "Draft" }]} />
            {mode === "auto" && (
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Start from" className="w-64">
                  <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
                </Field>
                <Button variant="secondary" onClick={() => setStartAt(toLocalInput(Date.now() + 2 * 60_000))}>Now</Button>
                <Button variant="ghost" title="Different order and intervals" onClick={() => setSeed(Math.random().toString(36).slice(2, 10))}><Shuffle className="h-4 w-4" /> Shuffle</Button>
              </div>
            )}
            {mode === "manual" && (
              <div className="grid gap-2 sm:grid-cols-2">
                {pages.filter((p) => selected.includes(p.id)).map((p) => (
                  <label key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg-soft px-3 py-2">
                    <span className="truncate text-[13px]">{p.name}</span>
                    <Input type="datetime-local" className="h-8 w-52 text-[13px]" value={manual[p.id] ?? ""}
                      onChange={(e) => setManual({ ...manual, [p.id]: e.target.value })} />
                  </label>
                ))}
                <p className="text-xs text-subtle sm:col-span-2">Pages without a time get the next free slot automatically.</p>
              </div>
            )}
            {mode === "draft" && <p className="text-sm text-muted">Saved without a time. Schedule it later from Posts.</p>}
          </div>
        </Card>
      </div>

      {/* Previzualizare */}
      <div className="xl:sticky xl:top-20 xl:self-start">
        <Card>
          <CardHeader title="Preview" subtitle={loading ? "calculating..." : slots ? `${slots.length} posts${warnCount ? ` · ${warnCount} warnings` : ""}` : "pick a video and Pages"}
            action={<Sparkles className={cn("h-4 w-4", loading ? "animate-pulse text-violet" : "text-volt")} />} />
          {previewErr && <p className="px-5 pt-4 text-sm text-danger">{previewErr}</p>}
          <ul className="max-h-[calc(100vh-280px)] divide-y divide-border overflow-y-auto">
            {slots?.map((s) => {
              const [tone, label] = RENDER_LABEL[s.render];
              const local = s.at ? pageLocalTime(s.at, s.timezone) : null;
              return (
                <li key={s.pageId} className="px-5 py-3">
                  <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setOpen(open === s.pageId ? null : s.pageId)}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm"><span className="truncate font-medium">{s.pageName}</span> <PlatformBadge platform={s.platform} /></div>
                      <div className={cn("mt-1 text-xs text-muted", open === s.pageId ? "whitespace-pre-wrap" : "line-clamp-1")}>{s.caption}</div>
                      {s.warnings.map((w) => <div key={w} className="mt-1 flex items-center gap-1 text-[11px] text-warn"><AlertTriangle className="h-3 w-3" />{w}</div>)}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[13px] tabular-nums text-fg">{s.at ? fmtDateTime(s.at) : "draft"}</div>
                      {local && <div className="text-[10px] text-subtle">{local}</div>}
                      <Badge tone={tone} className="mt-1">{label}</Badge>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="border-t border-border p-4">
            <Button variant="primary" className="w-full justify-center" disabled={saving || !slots?.length || !editId} onClick={submit}>
              <Send className="h-4 w-4" />
              {mode === "draft" ? "Save draft" : `Schedule ${selected.length} posts`}
            </Button>
            <p className="mt-2 text-center text-[11px] text-subtle">Times are in your time zone. Publishing only runs while the worker is running.</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
