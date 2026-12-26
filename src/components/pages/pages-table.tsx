"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Layers, Search, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AiTag } from "@/components/ui/ai-tag";
import { Input, Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { api } from "@/components/ui/api";
import { PlatformIcon } from "@/components/brand/platform-icons";
import { Avatar, GoalBar, MiniBars } from "@/components/analytics/bits";
import { ClientDot, type ClientOption } from "@/components/workspaces/clients";
import { cn, compact, timeAgo, timeUntil } from "@/lib/utils";
import type { PageStat } from "@/server/services/analytics";

type Ws = { id: string; name: string; color: string; clientId?: string | null };
type Filter = "all" | "attention" | "active" | "paused";
type GroupBy = "" | "client" | "workspace";
type SortKey = "name" | "today" | "posts" | "views" | "avg" | "followers";

const PLATFORM_NAMES: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", youtube: "YouTube", tiktok: "TikTok" };

export function PagesTable({ pages, workspaces, clients = [], days = 7, hideWorkspace = false, defaultGroup = false }: {
  pages: PageStat[]; workspaces: Ws[]; clients?: ClientOption[]; days?: number; hideWorkspace?: boolean; defaultGroup?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [platform, setPlatform] = useState("");
  const [ws, setWs] = useState("");
  const [client, setClient] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>(defaultGroup && !hideWorkspace && workspaces.length > 0 ? "workspace" : "");
  const group = groupBy !== "";
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [moveTo, setMoveTo] = useState("");

  const counts = {
    all: pages.length,
    attention: pages.filter((p) => p.attention).length,
    active: pages.filter((p) => p.active).length,
    paused: pages.filter((p) => !p.active).length,
  };

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = pages.filter((p) => {
      if (filter === "attention" && !p.attention) return false;
      if (filter === "active" && !p.active) return false;
      if (filter === "paused" && p.active) return false;
      if (platform && p.platform !== platform) return false;
      if (ws === "none" && p.workspaceId) return false;
      if (ws && ws !== "none" && p.workspaceId !== ws) return false;
      if (client && (p.clientId ?? "none") !== client) return false;
      if (s && ![p.name, p.handle ?? "", p.workspaceName ?? "", p.clientName ?? "", p.platform].some((x) => x.toLowerCase().includes(s))) return false;
      return true;
    });
    const val = (p: PageStat): number | string =>
      sort.key === "name" ? p.name.toLowerCase().replace(/^@/, "")
        : sort.key === "today" ? p.postedToday
        : sort.key === "posts" ? p.postsInRange
        : sort.key === "views" ? p.viewsInRange
        : sort.key === "avg" ? p.avgViews
        : (p.followers ?? -1);
    return [...list].sort((a, b) => {
      const x = val(a), y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [pages, q, filter, platform, ws, client, sort]);

  const groups = useMemo(() => {
    if (!group) return [{ id: "_all", name: "", color: "", rows }];
    if (groupBy === "client") {
      return [...clients.map((c) => ({ ...c, rows: rows.filter((p) => p.clientId === c.id) })), { id: "none", name: "No client", color: "", rows: rows.filter((p) => !p.clientId) }].filter((g) => g.rows.length);
    }
    const out = workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color, rows: rows.filter((p) => p.workspaceId === w.id) }));
    out.push({ id: "none", name: "No workspace", color: "", rows: rows.filter((p) => !p.workspaceId) });
    return out.filter((g) => g.rows.length);
  }, [group, groupBy, rows, workspaces, clients]);

  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const allVisible = rows.length > 0 && rows.every((p) => selected.has(p.id));

  const move = async () => {
    try {
      const r = await api<{ moved: number }>("/api/pages/assign", { method: "POST", json: { pageIds: [...selected], workspaceId: moveTo === "none" ? null : moveTo } });
      toast(`${r.moved} Pages moved`);
      setSelected(new Set());
      setMoveTo("");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const remove = async () => {
    const n = selected.size;
    if (!confirm(`Remove ${n} ${n === 1 ? "Page" : "Pages"} from AppMaxing? Their scheduled posts are removed too, and they won't come back when the Meta account syncs. Already published posts stay on Facebook and Instagram.`)) return;
    try {
      const r = await api<{ removed: number }>("/api/pages/remove", { method: "POST", json: { pageIds: [...selected] } });
      toast(`${r.removed} ${r.removed === 1 ? "Page" : "Pages"} removed`);
      setSelected(new Set());
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const th = { sort, onSort: (k: SortKey) => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : k === "name" ? 1 : -1 })) };

  const platforms = [...new Set(pages.map((p) => p.platform))];

  return (
    <div className="space-y-3">
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border bg-bg-soft p-0.5">
        {([["all", "All"], ["attention", "Needs attention"], ["active", "Active"], ["paused", "Paused"]] as Array<[Filter, string]>).map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)}
            className={cn("rounded-md px-3 py-1.5 text-[13px] transition", filter === id ? "bg-card-hover text-fg ring-1 ring-border-strong" : "text-muted hover:text-fg")}>
            {label} <span className="ml-1 tabular-nums text-subtle">{counts[id]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-56 sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={clients.length ? "Search Page, workspace or client" : "Search Page, handle or workspace"} className="h-9 pl-9 text-[13px]" />
        </div>
        {!hideWorkspace && clients.length > 0 && (
          <Select aria-label="Client" value={client} onChange={(e) => { setClient(e.target.value); setWs(""); }} className="h-9 w-auto min-w-36 text-[13px]">
            <option value="">All clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="none">No client</option>
          </Select>
        )}
        {!hideWorkspace && (
          <Select value={ws} onChange={(e) => setWs(e.target.value)} className="h-9 w-auto min-w-40 text-[13px]">
            <option value="">All workspaces</option>
            {workspaces.filter((w) => !client || (w.clientId ?? "none") === client).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            <option value="none">No workspace</option>
          </Select>
        )}
        <Select value={platform} onChange={(e) => setPlatform(e.target.value)} className="h-9 w-auto min-w-36 text-[13px]">
          <option value="">All platforms</option>
          {platforms.map((p) => <option key={p} value={p}>{PLATFORM_NAMES[p] ?? p}</option>)}
        </Select>
        {!hideWorkspace && workspaces.length > 0 && (
          <Select aria-label="Group by" value={groupBy} onChange={(e) => { setGroupBy(e.target.value as GroupBy); setCollapsed(new Set()); }} className="h-9 w-auto min-w-40 text-[13px]">
            <option value="">No grouping</option>
            {clients.length > 0 && <option value="client">Group by client</option>}
            <option value="workspace">Group by workspace</option>
          </Select>
        )}
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-volt/30 bg-volt/5 px-3 py-2 text-sm">
          <span>{selected.size} selected</span>
          <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className="h-8 w-auto min-w-44 text-[13px]">
            <option value="">Move to workspace...</option>
            {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            <option value="none">No workspace</option>
          </Select>
          <Button size="sm" variant="primary" disabled={!moveTo} onClick={move}>Move</Button>
          <Button size="sm" variant="danger" onClick={remove}><Trash2 className="h-3.5 w-3.5" /> Remove</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      )}

      {/* Telefon: carduri in loc de tabel */}
      <div className="space-y-3 md:hidden">
        {groups.map((g) => (
          <div key={g.id} className="overflow-hidden rounded-xl border border-border bg-card/80">
            {group && (
              <button onClick={() => setCollapsed((c) => { const n = new Set(c); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })}
                className="flex w-full items-center gap-2 border-b border-border bg-bg-soft/60 px-3 py-2 text-sm">
                {collapsed.has(g.id) ? <ChevronRight className="h-4 w-4 text-subtle" /> : <ChevronDown className="h-4 w-4 text-subtle" />}
                {groupBy === "client" ? <ClientDot color={g.color} /> : g.color ? <Avatar name={g.name} color={g.color} className="h-5 w-5 text-[10px]" /> : <Layers className="h-4 w-4 text-subtle" />}
                <span className="truncate font-medium">{g.name}</span>
                <Badge tone="neutral">{g.rows.length} Pages</Badge>
              </button>
            )}
            {!collapsed.has(g.id) && (
              <div className="divide-y divide-border">
                {g.rows.map((p) => (
                  <div key={p.id} className={cn("px-3 py-3", !p.active && "opacity-60")}>
                    <div className="flex items-center gap-3">
                      <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.name}`} className="accent-[var(--color-volt)]" />
                      <Link href={`/pages/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                        <Avatar src={p.avatarUrl} name={p.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{p.name}</span>
                          {p.aiInfluencer && <AiTag className="my-1" />}
                          <span className="flex min-w-0 items-center gap-1.5 text-xs text-subtle">
                            <PlatformIcon platform={p.platform} className="h-3 w-3 shrink-0" /> {!p.clientName && (PLATFORM_NAMES[p.platform] ?? p.platform)}
                            {p.hidden && <span className="rounded bg-violet/20 px-1.5 text-[10px] font-medium text-[#b9a8ff]">Hidden</span>}
                            {!hideWorkspace && p.workspaceName && <>{!p.clientName && <span>·</span>}<span className="truncate">{p.workspaceName}</span></>}
                            {!hideWorkspace && groupBy !== "client" && p.clientName && <><span>·</span><span className="truncate text-muted">{p.clientName}</span></>}
                          </span>
                        </span>
                      </Link>
                      <div className="shrink-0">
                        {!p.active ? <Badge tone="neutral">Paused</Badge>
                          : p.attention && p.attention !== "Nothing scheduled" ? <Badge tone="danger" className="max-w-[120px] truncate">{p.attention}</Badge>
                          : p.attention ? <Badge tone="warn">{p.attention}</Badge>
                          : <Badge tone="ok">Active</Badge>}
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 pl-7 text-xs">
                      <div><div className="text-subtle">Today</div><div className="mt-1 text-sm tabular-nums">{p.postedToday}<span className="text-subtle">/{p.goalToday}</span></div></div>
                      <div><div className="text-subtle">Views {days}d</div><div className="mt-1 text-sm tabular-nums">{compact(p.viewsInRange)}</div></div>
                      <div><div className="text-subtle">Followers</div><div className="mt-1 text-sm tabular-nums">{compact(p.followers)}</div></div>
                    </div>
                    {p.statsError && <StaleNote p={p} className="mt-2 pl-7" />}
                    <div className="mt-2 pl-7 text-xs text-muted">
                      {p.nextPostAt ? <>Next {timeUntil(p.nextPostAt)} <span className="text-subtle">· {p.upcoming} queued</span></> : p.lastPostAt ? <span className="text-subtle">Last post {timeAgo(p.lastPostAt)}</span> : <span className="text-subtle">Nothing scheduled</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {rows.length === 0 && <div className="rounded-xl border border-border bg-card/80 px-5 py-10 text-center text-sm text-muted">No Pages match these filters.</div>}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-border bg-card/80 md:block">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="border-b border-border text-left text-[13px] text-muted">
            <tr>
              <th className="w-10 px-3 py-2.5">
                <input type="checkbox" checked={allVisible} aria-label="Select all"
                  onChange={() => setSelected(allVisible ? new Set() : new Set(rows.map((p) => p.id)))} className="accent-[var(--color-volt)]" />
              </th>
              <Th {...th} k="name">Page</Th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <Th {...th} k="today">Today</Th>
              <th className="px-3 py-2.5 font-medium">Last {days} days</th>
              <Th {...th} k="posts" className="text-right">Posts</Th>
              <Th {...th} k="views" className="text-right">Views</Th>
              <Th {...th} k="avg" className="text-right">Avg views</Th>
              <Th {...th} k="followers" className="text-right">Followers</Th>
              <th className="px-3 py-2.5 font-medium">Next post</th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.id} className="divide-y divide-border">
              {group && (
                <tr className="bg-bg-soft/60">
                  <td colSpan={10} className="px-3 py-2">
                    <button onClick={() => setCollapsed((c) => { const n = new Set(c); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })}
                      className="flex items-center gap-2 text-sm">
                      {collapsed.has(g.id) ? <ChevronRight className="h-4 w-4 text-subtle" /> : <ChevronDown className="h-4 w-4 text-subtle" />}
                      {groupBy === "client" ? <ClientDot color={g.color} /> : g.color ? <Avatar name={g.name} color={g.color} className="h-5 w-5 text-[10px]" /> : <Layers className="h-4 w-4 text-subtle" />}
                      {groupBy === "workspace" && g.id !== "none" ? <Link href={`/workspaces/${g.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>{g.name}</Link> : <span className={cn("font-medium", g.id === "none" && "text-muted")}>{g.name}</span>}
                      <Badge tone="neutral">{g.rows.length} Pages</Badge>
                    </button>
                  </td>
                </tr>
              )}
              {!collapsed.has(g.id) && g.rows.map((p) => (
                <tr key={p.id} className={cn("transition hover:bg-card-hover/60", !p.active && "opacity-60")}>
                  <td className="px-3 py-2.5"><input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.name}`} className="accent-[var(--color-volt)]" /></td>
                  <td className="px-3 py-2.5">
                    <Link href={`/pages/${p.id}`} className="flex items-center gap-3">
                      <Avatar src={p.avatarUrl} name={p.name} />
                      <span className="min-w-0">
                        <span className="block max-w-[220px] truncate font-medium hover:underline">{p.name}</span>
                        {p.aiInfluencer && <AiTag className="my-1" />}
                        <span className="flex items-center gap-1.5 text-xs text-subtle">
                          <PlatformIcon platform={p.platform} className="h-3 w-3" /> {PLATFORM_NAMES[p.platform] ?? p.platform}
                          {p.hidden && <span className="rounded bg-violet/20 px-1.5 text-[10px] font-medium text-[#b9a8ff]">Hidden</span>}
                          {!hideWorkspace && p.workspaceName && <><span>·</span><span className="truncate">{p.workspaceName}</span></>}
                            {!hideWorkspace && groupBy !== "client" && p.clientName && <><span>·</span><span className="truncate text-muted">{p.clientName}</span></>}
                        </span>
                        {p.statsError && <StaleNote p={p} className="max-w-[220px] truncate" />}
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">
                    {!p.active ? <Badge tone="neutral">Paused</Badge>
                      : p.attention && p.attention !== "Nothing scheduled" ? <Badge tone="danger" className="max-w-[180px] truncate">{p.attention}</Badge>
                      : p.attention ? <Badge tone="warn">{p.attention}</Badge>
                      : <Badge tone="ok">Active</Badge>}
                  </td>
                  <td className="px-3 py-2.5"><GoalBar done={p.postedToday} goal={p.goalToday} /></td>
                  <td className="px-3 py-2.5"><MiniBars values={p.perDay} goal={p.postsPerDay} /></td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{p.postsInRange}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{compact(p.viewsInRange)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{compact(p.avgViews)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{compact(p.followers)}</td>
                  <td className="px-3 py-2.5 text-xs text-muted">
                    {p.nextPostAt ? <>{timeUntil(p.nextPostAt)} <span className="text-subtle">· {p.upcoming} queued</span></> : p.lastPostAt ? <span className="text-subtle">last {timeAgo(p.lastPostAt)}</span> : <span className="text-subtle">-</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
        {rows.length === 0 && <div className="px-5 py-10 text-center text-sm text-muted">No Pages match these filters.</div>}
      </div>
      <div className="text-center text-xs text-subtle">Showing {rows.length} of {pages.length} Pages</div>
    </div>
  );
}

/** Meta n-a raspuns la ultima verificare: cifrele de pe rand sunt vechi. */
function StaleNote({ p, className }: { p: PageStat; className?: string }) {
  return <span className={cn("block text-xs text-danger", className)} title={p.statsError ?? undefined}>Not up to date{p.statsAt ? `, numbers from ${timeAgo(p.statsAt)}` : ""}</span>;
}

type Sort = { key: SortKey; dir: 1 | -1 };

function Th({ k, children, className, sort, onSort }: { k: SortKey; children: React.ReactNode; className?: string; sort: Sort; onSort: (k: SortKey) => void }) {
  return (
    <th className={cn("px-3 py-2.5 font-medium", className)}>
      <button onClick={() => onSort(k)} className={cn("inline-flex items-center gap-1 hover:text-fg", sort.key === k && "text-fg")}>
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </button>
    </th>
  );
}

/** Paginile eliminate nu revin la sincronizare; de aici pot fi permise din nou. */
export function RemovedPagesNote({ count }: { count: number }) {
  const router = useRouter();
  const toast = useToast();
  if (count <= 0) return null;
  return (
    <p className="mt-3 text-xs text-subtle">
      {count} removed {count === 1 ? "Page is" : "Pages are"} skipped when your Meta accounts sync.{" "}
      <button className="text-muted underline hover:text-fg" onClick={async () => {
        try {
          await api("/api/pages/remove", { method: "DELETE" });
          toast("They come back on the next Refresh of the Meta account (Connections)");
          router.refresh();
        } catch (e) {
          toast((e as Error).message, "error");
        }
      }}>Allow them again</button>
    </p>
  );
}
