"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { Segmented, Select } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { AiTag } from "@/components/ui/ai-tag";
import { cn } from "@/lib/utils";
import { fmtTime, STATUS_COLOR, type TargetRow } from "./common";
import { TargetPanel } from "./target-panel";

type View = "month" | "week";
const DOT: Record<string, string> = { draft: "bg-subtle", scheduled: "bg-volt", publishing: "bg-violet", published: "bg-ok", failed: "bg-danger", canceled: "bg-border-strong" };
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function startOfWeek(d: Date) {
  const s = startOfDay(d);
  const dow = (s.getDay() + 6) % 7; // luni = 0
  return new Date(s.getFullYear(), s.getMonth(), s.getDate() - dow);
}
function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}
const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const when = (r: TargetRow) => r.target.publishedAt ?? r.target.scheduledAt ?? 0;

export function CalendarView({ pages }: { pages: Array<{ id: string; name: string }> }) {
  const toast = useToast();
  const [view, setView] = useState<View>("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [pageId, setPageId] = useState("");
  const [rows, setRows] = useState<TargetRow[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);

  const range = useMemo(() => {
    if (view === "week") {
      const from = startOfWeek(anchor);
      return { from, days: Array.from({ length: 7 }, (_, i) => addDays(from, i)) };
    }
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const from = startOfWeek(first);
    return { from, days: Array.from({ length: 42 }, (_, i) => addDays(from, i)) };
  }, [view, anchor]);

  const load = useCallback(async () => {
    const from = range.days[0].getTime();
    const to = addDays(range.days[range.days.length - 1], 1).getTime();
    try {
      setRows(await api<TargetRow[]>(`/api/calendar?from=${from}&to=${to}${pageId ? `&pageId=${pageId}` : ""}`));
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }, [range, pageId, toast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);

  const byDay = useMemo(() => {
    const m = new Map<string, TargetRow[]>();
    for (const r of rows) {
      const k = key(new Date(when(r)));
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    for (const list of m.values()) list.sort((a, b) => when(a) - when(b));
    return m;
  }, [rows]);

  const move = (dir: number) =>
    setAnchor((a) => (view === "week" ? addDays(a, 7 * dir) : new Date(a.getFullYear(), a.getMonth() + dir, 1)));

  /** Drag & drop: muta in ziua noua, pastrand ora. */
  const drop = async (targetId: string, day: Date) => {
    const r = rows.find((x) => x.target.id === targetId);
    if (!r?.target.scheduledAt) return;
    const old = new Date(r.target.scheduledAt);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), old.getHours(), old.getMinutes(), old.getSeconds()).getTime();
    if (at === r.target.scheduledAt) return;
    if (at < new Date().getTime()) return toast("You can't move a post into the past", "error");
    try {
      const res = await api<{ warnings: string[] }>(`/api/targets/${targetId}`, { method: "PATCH", json: { action: "reschedule", at } });
      toast(res.warnings.length ? `Moved, but: ${res.warnings.join("; ")}` : "Moved", res.warnings.length ? "error" : "ok");
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const title =
    view === "week"
      ? `${range.days[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} - ${range.days[6].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
      : anchor.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const today = key(new Date());
  const openRow = rows.find((r) => r.target.id === open);
  const counts = rows.reduce<Record<string, number>>((a, r) => ((a[r.target.status] = (a[r.target.status] ?? 0) + 1), a), {});

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button size="icon" variant="secondary" onClick={() => move(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <Button size="icon" variant="secondary" onClick={() => move(1)}><ChevronRight className="h-4 w-4" /></Button>
          <Button size="sm" variant="ghost" onClick={() => setAnchor(new Date())}>Today</Button>
        </div>
        <h2 className="font-display text-lg font-semibold capitalize">{title}</h2>
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:gap-3">
          <div className="hidden gap-3 text-xs text-muted lg:flex">
            {["scheduled", "published", "failed"].map((s) => (
              <span key={s} className="flex items-center gap-1.5"><span className={cn("h-2.5 w-2.5 rounded-sm border", STATUS_COLOR[s])} />{{ scheduled: "programate", published: "publicate", failed: "esuate" }[s]} {counts[s] ?? 0}</span>
            ))}
          </div>
          <Select value={pageId} onChange={(e) => setPageId(e.target.value)} className="h-9 min-w-0 flex-1 text-[13px] sm:w-48 sm:flex-none">
            <option value="">All Pages</option>
            {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Segmented value={view} onChange={setView} options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }]} />
          <LinkButton href="/composer" variant="primary" size="sm"><Plus className="h-4 w-4" /> Post</LinkButton>
        </div>
      </div>

      {/* Telefon, saptamana: lista pe zile in loc de 7 coloane inguste */}
      {view === "week" && (
        <div className="space-y-3 md:hidden">
          {range.days.map((d) => {
            const k = key(d);
            const list = byDay.get(k) ?? [];
            return (
              <Card key={k} className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-border bg-bg-soft/60 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2">
                    <span className={cn("font-medium", k === today && "rounded-md bg-volt px-1.5 text-[#0E0F14]")}>
                      {d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                    </span>
                    {k === today && <span className="text-xs text-volt">Today</span>}
                  </span>
                  <span className="text-xs text-subtle">{list.length ? `${list.length} ${list.length === 1 ? "post" : "posts"}` : "No posts"}</span>
                </div>
                {list.length > 0 && (
                  <div className="divide-y divide-border">
                    {list.map((r) => (
                      <button key={r.target.id} onClick={() => setOpen(r.target.id)}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left transition hover:bg-card-hover/60">
                        {r.videoThumbUrl ? <img src={r.videoThumbUrl} alt="" className="h-11 w-[25px] shrink-0 rounded object-cover" /> : <span className="h-11 w-[25px] shrink-0 rounded bg-card-hover" />}
                        <span className="w-11 shrink-0 text-sm tabular-nums text-muted">{fmtTime(when(r))}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{r.pageName}</span>
                          {r.aiInfluencer && <AiTag size="sm" className="my-0.5" />}
                          <span className="block truncate text-xs text-subtle">{r.postTitle}</span>
                        </span>
                        <span className={cn("shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] capitalize", STATUS_COLOR[r.target.status])}>{r.target.status}</span>
                      </button>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Card className={cn("overflow-hidden", view === "week" && "max-md:hidden")}>
        <div className="grid grid-cols-7 border-b border-border bg-bg-soft/60">
          {WEEKDAYS.map((d) => <div key={d} className="px-1 py-2 text-center text-[11px] md:px-3 md:text-left font-semibold uppercase tracking-wider text-subtle">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {range.days.map((d) => {
            const k = key(d);
            const list = byDay.get(k) ?? [];
            const outside = view === "month" && d.getMonth() !== anchor.getMonth();
            const max = view === "month" ? 4 : 999;
            return (
              <div key={k}
                onDragOver={(e) => { e.preventDefault(); setDragOver(k); }}
                onDragLeave={() => setDragOver((x) => (x === k ? null : x))}
                onDrop={(e) => { e.preventDefault(); setDragOver(null); drop(e.dataTransfer.getData("text/plain"), d); }}
                className={cn("border-b border-r border-border p-1 transition-colors md:p-1.5 [&:nth-child(7n)]:border-r-0",
                  view === "week" ? "min-h-[560px]" : "min-h-[64px] md:min-h-[120px]", outside && "bg-bg-soft/40", dragOver === k && "bg-volt/5")}>
                <div className={cn("mb-1 flex items-center justify-center px-1 text-xs md:justify-between", outside ? "text-subtle" : "text-muted")}>
                  <span className={cn(k === today && "rounded-md bg-volt px-1.5 font-semibold text-[#0E0F14]")}>{d.getDate()}</span>
                  {list.length > 0 && <span className="text-[10px] text-subtle max-md:hidden">{list.length}</span>}
                </div>
                {/* Telefon, luna: doar numarul de postari; apasat deschide saptamana */}
                {list.length > 0 && (
                  <button onClick={() => { setAnchor(d); setView("week"); }}
                    className="flex w-full flex-wrap justify-center gap-0.5 pt-1 md:hidden" aria-label={`${list.length} posts`}>
                    {list.slice(0, 6).map((r) => <span key={r.target.id} className={cn("h-1.5 w-1.5 rounded-full", DOT[r.target.status] ?? "bg-subtle")} />)}
                    {list.length > 6 && <span className="w-full text-center text-[10px] leading-none text-subtle">+{list.length - 6}</span>}
                  </button>
                )}
                <div className="space-y-1 max-md:hidden">
                  {list.slice(0, max).map((r) => (
                    <button key={r.target.id} draggable={r.target.status === "scheduled" || r.target.status === "draft"}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", r.target.id)}
                      onClick={() => setOpen(r.target.id)}
                      className={cn("flex w-full items-center gap-1.5 rounded-md border px-1.5 py-1 text-left text-[11px] leading-tight transition hover:brightness-125", STATUS_COLOR[r.target.status])}>
                      {view === "week" && r.videoThumbUrl && <img src={r.videoThumbUrl} alt="" className="h-7 w-4 shrink-0 rounded-sm object-cover" />}
                      <span className="min-w-0 flex-1">
                        <span className="block tabular-nums opacity-80">{fmtTime(when(r))}</span>
                        <span className="block truncate text-fg/90">{r.pageName}</span>
                        {r.aiInfluencer && <AiTag size="sm" short={view === "month"} className="my-0.5" />}
                        {view === "week" && <span className="block truncate text-[10px] opacity-60">{r.postTitle}</span>}
                      </span>
                    </button>
                  ))}
                  {list.length > max && (
                    <button onClick={() => { setAnchor(d); setView("week"); }} className="w-full px-1 text-left text-[11px] text-subtle hover:text-fg">+{list.length - max} more</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      <p className="mt-3 text-xs text-subtle max-md:hidden">Drag a scheduled post to another day to move it (the time is kept). Times are in your time zone.</p>

      {openRow && <TargetPanel key={openRow.target.id + openRow.target.status + openRow.target.scheduledAt} row={openRow} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}
