"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Plus, Sparkles, Repeat, Search, Trash2, Type, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { splitList } from "@/lib/products";
import { cn, compact } from "@/lib/utils";

export type TextItem = { id: string; text: string; tags: string[]; pageIds: string[]; active: boolean; uses: number };
type Opt = { id: string; name: string };

const KINDS = {
  overlay: {
    endpoint: "/api/content/overlays",
    noun: "overlay",
    nounPlural: "overlays",
    newLabel: "New overlay",
    textHint: "one overlay per line",
    placeholder: "How to sleep 8 hours in economy\nDon't let an economy traveler see this\nPOV: you booked economy but slept like first class",
    split: (raw: string) => raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
  },
  description: {
    endpoint: "/api/content/descriptions",
    noun: "description",
    nounPlural: "descriptions",
    newLabel: "New description",
    textHint: "separate descriptions with a line containing ---",
    placeholder: "Bring the dreamy glow home ✨ Link in bio.\n---\nThe gift every mom is crying over this year 🎄 Shop now, link in bio.",
    split: (raw: string) => raw.split(/^\s*---\s*$/m).map((l) => l.trim()).filter(Boolean),
  },
} as const;

/** Descrieri gata facute: {{keyword}} si {{link}} vin din setarile workspace-ului (randul dispare daca lipsesc). */
export const DESCRIPTION_STARTERS = [
  "Best gift you'll buy this year 🎁😂\nComment \"{{keyword}}\" to get yours discounted 👇\nClick here to get yours 👉 {{link}}",
  "Wait for the end 😭👀\nComment \"{{keyword}}\" to get yours discounted 👇\nClick here to get yours 👉 {{link}}",
  "Everyone keeps asking where we got this 🙈\nComment \"{{keyword}}\" and I'll send you the discount 💸\nClick here to get yours 👉 {{link}}",
  "This made my whole week 😂🔥\nComment \"{{keyword}}\" to get yours discounted 👇\nClick here to get yours 👉 {{link}}",
  "You NEED this 😍\nComment \"{{keyword}}\" for a discount code 🎉\nClick here to get yours 👉 {{link}}",
];

/** Dialogul de adaugare: texte, taguri si Paginile pe care le primesc (gol = toate din workspace). */
function NewItems({ kind, workspaceId, pages, onClose, initial }: { kind: keyof typeof KINDS; workspaceId: string; pages: Opt[]; onClose: () => void; initial?: string[] }) {
  const k = KINDS[kind];
  const [raw, setRaw] = useState(() => (initial ?? []).join(kind === "description" ? "\n---\n" : "\n"));
  const [tags, setTags] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const texts = k.split(raw);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="my-10 w-full max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold">{k.newLabel}</h2>
            <p className="text-sm text-muted">Paste as many as you like. Each page gets a different one on every upload.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-card-hover hover:text-fg" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <Field label="Text" hint={`${texts.length} ${k.nounPlural} · ${k.textHint}`}>
          <Textarea rows={8} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={k.placeholder} />
        </Field>
        <Field label="Tags" hint="comma separated, optional" className="mt-3">
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="travel, hook, question" />
        </Field>
        <div className="mt-4">
          <div className="mb-1.5 flex items-baseline justify-between">
            <span className="text-[13px] font-medium text-fg/90">Pages</span>
            <span className="text-xs text-subtle">{sel.size ? `${sel.size} selected` : "none selected = all pages in this workspace"}</span>
          </div>
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
            {pages.map((p) => {
              const on = sel.has(p.id);
              return (
                <button key={p.id} type="button" onClick={() => setSel((s) => { const n = new Set(s); if (on) n.delete(p.id); else n.add(p.id); return n; })}
                  className={cn("rounded-md border px-2 py-1 text-xs transition", on ? "border-volt bg-volt/10 text-fg" : "border-border text-muted hover:text-fg")}>
                  {p.name}
                </button>
              );
            })}
            {pages.length === 0 && <span className="text-xs text-subtle">This workspace has no pages yet.</span>}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!texts.length || busy} onClick={async () => {
            setBusy(true);
            try {
              await api(k.endpoint, { method: "POST", json: { workspaceId, texts, tags: splitList(tags), pageIds: [...sel] } });
              toast(`${texts.length} ${texts.length === 1 ? k.noun : k.nounPlural} added`);
              onClose();
              router.refresh();
            } catch (e) {
              toast((e as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}>Add {texts.length || ""}</Button>
        </div>
      </div>
    </div>
  );
}

/** Tabelul cu overlay-urile de cont sau descrierile unui workspace (stil Content > Text overlays). */
export function TextItemsTable({ kind, items, pages, workspaceId }: { kind: keyof typeof KINDS; items: TextItem[]; pages: Opt[]; workspaceId: string }) {
  const k = KINDS[kind];
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "on" | "off">("all");
  const [busyStarter, setBusyStarter] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggested, setSuggested] = useState<string[] | null>(null);
  const toastAi = useToast();
  const aiSuggest = async () => {
    setSuggesting(true);
    try {
      const r = await api<{ suggestions: string[] }>("/api/ai/suggest", {
        method: "POST",
        json: { kind: kind === "description" ? "description" : "hook", examples: items.map((i) => i.text), count: 8 },
      });
      if (!r.suggestions.length) throw new Error("No new suggestions, try again");
      setSuggested(r.suggestions);
      setAdding(true);
    } catch (e) {
      toastAi((e as Error).message, "error");
    } finally {
      setSuggesting(false);
    }
  };
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const toast = useToast();
  const pageName = useMemo(() => new Map(pages.map((p) => [p.id, p.name])), [pages]);
  const rows = items.filter((i) => {
    if (filter === "on" && !i.active) return false;
    if (filter === "off" && i.active) return false;
    const s = q.trim().toLowerCase();
    return !s || i.text.toLowerCase().includes(s) || i.tags.some((t) => t.toLowerCase().includes(s));
  });
  const active = items.filter((i) => i.active).length;
  const linked = items.filter((i) => i.pageIds.length > 0).length;
  const uses = items.reduce((a, i) => a + i.uses, 0);

  const patch = async (id: string, json: Record<string, unknown>) => {
    try {
      await api(`${k.endpoint}/${id}`, { method: "PATCH", json });
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <>
      {adding && <NewItems kind={kind} workspaceId={workspaceId} pages={pages} initial={suggested ?? undefined} onClose={() => { setAdding(false); setSuggested(null); }} />}
      <div className="mb-4 grid grid-cols-2 divide-x divide-border overflow-hidden rounded-xl border border-border bg-card/70 md:grid-cols-4">
        {[
          { icon: Type, label: "Available", value: <>{active} <span className="text-sm text-subtle">/ {items.length}</span></> },
          { icon: Link2, label: "Linked to pages", value: <>{linked} <span className="text-sm text-subtle">/ {items.length}</span></> },
          { icon: Repeat, label: "Uses", value: compact(uses) },
          { icon: Type, label: "Pages in workspace", value: pages.length },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs text-subtle"><Icon className="h-3.5 w-3.5" />{label}</div>
            <div className="mt-1 font-display text-lg font-semibold tabular-nums">{value}</div>
          </div>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${k.nounPlural}`} className="h-9 pl-9 text-[13px]" />
        </div>
        <span className="flex-1" />
        {sel.size > 0 && (
          <Button size="sm" variant="danger" onClick={async () => {
            if (!confirm(`Delete ${sel.size} ${k.nounPlural}?`)) return;
            await api(k.endpoint, { method: "POST", json: { delete: [...sel] } });
            setSel(new Set());
            router.refresh();
          }}><Trash2 className="h-3.5 w-3.5" /> Delete {sel.size}</Button>
        )}
        <div className="inline-flex gap-0.5 rounded-lg border border-border bg-bg-soft p-0.5 text-[13px]">
          {([["all", "All", items.length], ["on", "Available", active], ["off", "Paused", items.length - active]] as const).map(([id, label, n]) => (
            <button key={id} onClick={() => setFilter(id)} className={cn("rounded-md px-3 py-1", filter === id ? "bg-card-hover text-fg ring-1 ring-border-strong" : "text-muted hover:text-fg")}>
              {label} <span className="text-subtle">{n}</span>
            </button>
          ))}
        </div>
        <Button size="sm" variant="secondary" disabled={suggesting} onClick={aiSuggest}>
          <Sparkles className="h-4 w-4" /> {suggesting ? "Thinking..." : "Let AI Suggest"}
        </Button>
        {kind === "description" && (
          <Button size="sm" variant="secondary" disabled={busyStarter} onClick={async () => {
            setBusyStarter(true);
            try {
              await api(k.endpoint, { method: "POST", json: { workspaceId, texts: DESCRIPTION_STARTERS } });
              router.refresh();
            } finally { setBusyStarter(false); }
          }}>Add starter templates</Button>
        )}
        <Button size="sm" variant="primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> {k.newLabel}</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card/70">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs text-subtle">
            <tr>
              <th className="w-10 px-3 py-2.5">
                <input type="checkbox" aria-label="Select all" className="accent-[var(--color-volt)]" checked={rows.length > 0 && rows.every((r) => sel.has(r.id))}
                  onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />
              </th>
              <th className="px-3 py-2.5 font-medium capitalize">{k.noun}</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 font-medium">Pages</th>
              <th className="px-3 py-2.5 text-right font-medium">Uses</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-card-hover/50">
                <td className="px-3 py-2.5">
                  <input type="checkbox" aria-label="Select" className="accent-[var(--color-volt)]" checked={sel.has(r.id)}
                    onChange={() => setSel((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} />
                </td>
                <td className="max-w-[560px] px-3 py-2.5">
                  <div className={cn("whitespace-pre-line", kind === "description" && "line-clamp-3 text-[13px]")}>{r.text}</div>
                  {r.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {r.tags.map((t) => <span key={t} className="rounded bg-bg-soft px-1.5 py-0.5 text-[11px] text-muted ring-1 ring-border">{t.startsWith("#") ? t : `#${t}`}</span>)}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <Switch checked={r.active} onChange={(v) => patch(r.id, { active: v })} label={<span className={cn("text-xs", r.active ? "text-ok" : "text-subtle")}>{r.active ? "Available" : "Paused"}</span>} />
                </td>
                <td className="px-3 py-2.5 text-xs text-muted">
                  {r.pageIds.length === 0 ? "All pages" : (
                    <span>{pageName.get(r.pageIds[0]) ?? "1 page"}{r.pageIds.length > 1 && <span className="ml-1 rounded bg-card-hover px-1.5 py-0.5 text-[11px]">+{r.pageIds.length - 1}</span>}</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.uses}</td>
                <td className="px-2">
                  <button aria-label="Delete" onClick={async () => { await api(`${k.endpoint}/${r.id}`, { method: "DELETE" }); router.refresh(); }}
                    className="rounded-md p-1.5 text-subtle hover:bg-card-hover hover:text-danger"><Trash2 className="h-3.5 w-3.5" /></button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-muted">No {k.nounPlural} yet. Press {k.newLabel} and paste a list.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
