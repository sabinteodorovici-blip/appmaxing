"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { LayoutGrid, List, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/form";
import { PlatformIcon } from "@/components/brand/platform-icons";
import { Avatar, GoalBar } from "@/components/analytics/bits";
import { cn, compact } from "@/lib/utils";
import { ClientDot, ClientSelect, type ClientOption } from "./clients";
import type { WorkspaceStat } from "@/server/services/analytics";

type Filter = "all" | "behind" | "not_started" | "goal_met" | "no_pages";
const STATUS: Record<WorkspaceStat["status"], [string, "neutral" | "warn" | "ok" | "volt"]> = {
  no_pages: ["No Pages", "neutral"],
  not_started: ["Not started", "neutral"],
  behind: ["Behind", "warn"],
  goal_met: ["Goal met", "ok"],
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function WorkspacesTable({ workspaces: all, clients }: { workspaces: WorkspaceStat[]; clients: ClientOption[] }) {
  /** "" = toti, "none" = fara client, altfel id-ul clientului */
  const [picked, setPicked] = useState("");
  const hasClients = clients.length > 0;
  const noClient = all.filter((w) => !w.clientId);
  const client = picked === "none" ? (noClient.length ? picked : "") : clients.some((c) => c.id === picked) ? picked : "";
  const workspaces = useMemo(() => (client ? all.filter((w) => (w.clientId ?? "none") === client) : all), [all, client]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<"name" | "pages" | "views" | "week">("name");
  const [grid, setGrid] = useState(false);
  const counts: Record<Filter, number> = {
    all: workspaces.length,
    behind: workspaces.filter((w) => w.status === "behind" || w.status === "not_started").length,
    not_started: workspaces.filter((w) => w.status === "not_started").length,
    goal_met: workspaces.filter((w) => w.status === "goal_met").length,
    no_pages: workspaces.filter((w) => w.status === "no_pages").length,
  };
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return workspaces
      .filter((w) => (filter === "all" ? true : filter === "behind" ? w.status === "behind" || w.status === "not_started" : w.status === filter))
      .filter((w) => !s || w.name.toLowerCase().includes(s))
      .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : sort === "pages" ? b.pages - a.pages : sort === "views" ? b.viewsInRange - a.viewsInRange : b.postsInRange - a.postsInRange);
  }, [workspaces, q, filter, sort]);
  const grouped = hasClients && !client;
  const groups: Group[] = grouped
    ? [...clients.map((c) => ({ ...c, rows: rows.filter((w) => w.clientId === c.id) })), { id: "none", name: "No client", color: null, rows: rows.filter((w) => !w.clientId) }].filter((g) => g.rows.length)
    : [{ id: "_all", name: "", color: null, rows }];

  return (
    <div className="space-y-3">
      {hasClients && (
        <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 lg:grid-cols-5">
          <ClientCard name="All clients" list={all} active={!client} onClick={() => setPicked("")} />
          {clients.map((c) => <ClientCard key={c.id} name={c.name} color={c.color} list={all.filter((w) => w.clientId === c.id)} active={client === c.id} onClick={() => setPicked(client === c.id ? "" : c.id)} />)}
          {noClient.length > 0 && <ClientCard name="No client" color={null} list={noClient} active={client === "none"} onClick={() => setPicked(client === "none" ? "" : "none")} />}
        </div>
      )}
      <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border bg-bg-soft p-0.5">
        {([["all", "All"], ["behind", "Behind today"], ["not_started", "Not started"], ["goal_met", "Goal met"], ["no_pages", "No Pages"]] as Array<[Filter, string]>).map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)}
            className={cn("rounded-md px-3 py-1.5 text-[13px] transition", filter === id ? "bg-card-hover text-fg ring-1 ring-border-strong" : "text-muted hover:text-fg")}>
            {label} <span className="ml-1 tabular-nums text-subtle">{counts[id]}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-0 sm:w-auto sm:min-w-56 sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search workspaces" className="h-9 pl-9 text-[13px]" />
        </div>
        <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-9 w-auto min-w-36 text-[13px]">
          <option value="name">Name</option><option value="pages">Most Pages</option><option value="week">Most posts this week</option><option value="views">Most views</option>
        </Select>
        <div className="flex rounded-lg border border-border bg-bg-soft p-0.5">
          <button onClick={() => setGrid(false)} className={cn("rounded-md p-1.5", !grid ? "bg-card-hover text-fg" : "text-muted")} aria-label="List"><List className="h-4 w-4" /></button>
          <button onClick={() => setGrid(true)} className={cn("rounded-md p-1.5", grid ? "bg-card-hover text-fg" : "text-muted")} aria-label="Grid"><LayoutGrid className="h-4 w-4" /></button>
        </div>
      </div>

      <div className={cn("space-y-5", !grid && "md:hidden")}>
        {groups.map((g) => (
          <section key={g.id}>
            {grouped && <GroupTitle group={g} className="mb-2" />}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {g.rows.map((w) => <WorkspaceCard key={w.id} w={w} clients={clients} />)}
            </div>
          </section>
        ))}
        {rows.length === 0 && <div className="rounded-xl border border-border bg-card/80 px-5 py-10 text-center text-sm text-muted">No workspaces match.</div>}
      </div>
      {!grid && (
        <div className="hidden overflow-x-auto rounded-xl border border-border bg-card/80 md:block">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-border text-left text-[13px] text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Workspace</th>
                {hasClients && <th className="px-4 py-2.5 font-medium">Client</th>}
                <th className="px-4 py-2.5 font-medium">Pages</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Today</th>
                <th className="px-4 py-2.5 text-right font-medium">This week</th>
                <th className="px-4 py-2.5 text-right font-medium">Views</th>
                <th className="px-4 py-2.5 text-right font-medium">Followers</th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.id} className="divide-y divide-border border-b border-border last:border-b-0">
                {grouped && <tr className="bg-bg-soft/60"><td colSpan={8} className="px-4 py-2"><GroupTitle group={g} /></td></tr>}
                {g.rows.map((w) => (
                  <tr key={w.id} className="transition hover:bg-card-hover/60">
                    <td className="px-4 py-3">
                      <Link href={`/workspaces/${w.id}`} className="flex items-center gap-3">
                        <Avatar name={w.name} color={w.color} className="h-8 w-8" />
                        <span>
                          <span className="block font-medium hover:underline">{w.name}</span>
                          {w.attention > 0 && <span className="text-xs text-warn">{w.attention} need attention</span>}
                        </span>
                      </Link>
                    </td>
                    {hasClients && <td className="px-4 py-3"><ClientSelect workspaceId={w.id} clientId={w.clientId} clients={clients} className="w-36" /></td>}
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2"><span className="tabular-nums">{w.pages}</span>
                        {Object.entries(w.platforms).map(([p, n]) => <span key={p} className="flex items-center gap-1 text-xs text-subtle"><PlatformIcon platform={p} className="h-3 w-3" />{n}</span>)}
                      </span>
                    </td>
                    <td className="px-4 py-3"><Badge tone={STATUS[w.status][1]}>{STATUS[w.status][0]}</Badge></td>
                    <td className="px-4 py-3"><GoalBar done={w.postedToday} goal={w.goalToday} /></td>
                    <td className="px-4 py-3 text-right tabular-nums">{w.postsInRange} <span className="text-subtle">posts</span></td>
                    <td className="px-4 py-3 text-right tabular-nums">{compact(w.viewsInRange)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{compact(w.followers)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          {rows.length === 0 && <div className="px-5 py-10 text-center text-sm text-muted">No workspaces match.</div>}
        </div>
      )}
      <div className="text-center text-xs text-subtle">Showing {rows.length} of {workspaces.length} workspaces</div>
    </div>
  );
}

type Group = { id: string; name: string; color: string | null; rows: WorkspaceStat[] };

function GroupTitle({ group, className }: { group: Group; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2 text-sm", className)}>
      <ClientDot color={group.color} /> <span className="truncate font-medium">{group.name}</span>
      <span className="text-xs text-subtle">{plural(group.rows.length, "workspace")}</span>
    </div>
  );
}

/** Totalurile unui client; apasat, filtreaza lista. */
function ClientCard({ name, color, list, active, onClick }: { name: string; color?: string | null; list: WorkspaceStat[]; active: boolean; onClick: () => void }) {
  const sum = (k: "pages" | "postedToday" | "goalToday" | "viewsInRange") => list.reduce((a, w) => a + w[k], 0);
  return (
    <button onClick={onClick} aria-pressed={active}
      className={cn("rounded-xl border bg-card/80 p-3 text-left transition sm:p-4", active ? "border-volt/60 ring-1 ring-volt/30" : "border-border hover:border-border-strong")}>
      <span className="flex items-center gap-2">{color !== undefined && <ClientDot color={color} />}<span className="truncate font-medium">{name}</span></span>
      <span className="mt-0.5 block text-xs text-subtle">{plural(list.length, "workspace")} · {plural(sum("pages"), "Page")}</span>
      <span className="mt-2 flex flex-wrap gap-x-3 text-xs text-muted">
        <span>Today <span className="tabular-nums text-fg">{sum("postedToday")}/{sum("goalToday")}</span></span>
        <span>Views <span className="tabular-nums text-fg">{compact(sum("viewsInRange"))}</span></span>
      </span>
    </button>
  );
}

function WorkspaceCard({ w, clients }: { w: WorkspaceStat; clients: ClientOption[] }) {
  return (
    <div className="rounded-xl border border-border bg-card/80 transition hover:border-border-strong">
      <Link href={`/workspaces/${w.id}`} className="block p-5">
        <div className="flex items-center gap-3">
          <Avatar name={w.name} color={w.color} />
          <div className="min-w-0 flex-1"><div className="truncate font-medium">{w.name}</div><div className="text-xs text-subtle">{w.pages} Pages</div></div>
          <Badge tone={STATUS[w.status][1]}>{STATUS[w.status][0]}</Badge>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
          <div><div className="text-xs text-subtle">Today</div><div className="tabular-nums">{w.postedToday}/{w.goalToday}</div></div>
          <div><div className="text-xs text-subtle">This week</div><div className="tabular-nums">{w.postsInRange} posts</div></div>
          <div><div className="text-xs text-subtle">Views</div><div className="tabular-nums">{compact(w.viewsInRange)}</div></div>
        </div>
      </Link>
      {clients.length > 0 && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-2.5">
          <span className="text-xs text-subtle">Client</span>
          <ClientSelect workspaceId={w.id} clientId={w.clientId} clients={clients} className="w-40" />
        </div>
      )}
    </div>
  );
}
