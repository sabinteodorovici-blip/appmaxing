"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, RefreshCw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { COMMON_TIMEZONES, formatMinute, parseMinute } from "@/lib/timezone";
import { parseTags } from "@/lib/caption-variant";

export type EditablePage = {
  id: string; name: string; platform: string; handle: string | null; defaultTemplateId: string | null;
  hookPool: string[]; allowMirror: boolean; active: boolean; variantSalt: string; workspaceId: string | null;
  postsPerDay: number; minGapMinutes: number; activeFrom: number; activeTo: number; timezone: string; hashtags: string[];
  repurpose: boolean; hidden?: boolean;
};
type Draft = Omit<EditablePage, "id" | "variantSalt"> & { hookText: string; tagText: string };
type Opt = { id: string; name: string; workspaceIds?: string[] };

const empty = (workspaceId: string | null = null): Draft => ({
  name: "", platform: "facebook", handle: "", defaultTemplateId: null, hookPool: [], allowMirror: false, active: true, hookText: "", workspaceId,
  postsPerDay: 3, minGapMinutes: 150, activeFrom: 480, activeTo: 1320, timezone: "Europe/Bucharest", hashtags: [], tagText: "",
  repurpose: false, hidden: false,
});

const toPayload = (d: Draft, canHide = false) => ({
  ...d,
  hidden: canHide ? !!d.hidden : undefined,
  hookPool: d.hookText.split("\n").map((s) => s.trim()).filter(Boolean),
  hashtags: parseTags(d.tagText),
  hookText: undefined,
  tagText: undefined,
});

/** Template-urile permise in workspace-ul ales (gol = permis peste tot). */
export function allowedTemplates<T extends { workspaceIds?: string[] }>(templates: T[], workspaceId: string | null | undefined) {
  return templates.filter((t) => !t.workspaceIds?.length || (!!workspaceId && t.workspaceIds.includes(workspaceId)));
}

function PageForm({ initial, templates, workspaces, connected, onSave, onCancel, saveLabel = "Save", canHide = false }: {
  initial: Draft; templates: Opt[]; workspaces: Opt[]; connected?: boolean; onSave: (d: Draft) => Promise<void>; onCancel?: () => void; saveLabel?: string; canHide?: boolean;
}) {
  const [d, setD] = useState(initial);
  const tpls = allowedTemplates(templates, d.workspaceId);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Page name"><Input value={d.name} disabled={connected} title={connected ? "Comes from Meta. Rename the Page there and it updates here by itself." : undefined} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. Gadgets Daily" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Platform">
          <Select value={d.platform} disabled={connected} onChange={(e) => setD({ ...d, platform: e.target.value })}>
            <option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="youtube">YouTube</option><option value="tiktok">TikTok</option>
          </Select>
        </Field>
        <Field label="Handle"><Input value={d.handle ?? ""} onChange={(e) => setD({ ...d, handle: e.target.value })} placeholder="@page" /></Field>
      </div>
      <Field label="Workspace">
        <Select value={d.workspaceId ?? ""} onChange={(e) => setD({ ...d, workspaceId: e.target.value || null })}>
          <option value="">No workspace</option>
          {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </Select>
      </Field>
      <Field label="Default template" hint="used when the edit has no template">
        <Select value={d.defaultTemplateId ?? ""} onChange={(e) => setD({ ...d, defaultTemplateId: e.target.value || null })}>
          <option value="">The edit&apos;s template</option>
          {tpls.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </Field>
      <div className="flex flex-wrap items-end gap-5 pb-2 sm:col-span-2">
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label="Active" />
        <Switch checked={d.allowMirror} onChange={(allowMirror) => setD({ ...d, allowMirror })} label="Allow mirrored variants" />
        <Switch checked={d.repurpose} onChange={(repurpose) => setD({ ...d, repurpose })} label="Repurpose every upload" />
        {canHide && <Switch checked={!!d.hidden} onChange={(hidden) => setD({ ...d, hidden })} label="Hidden page (admin only)" />}
      </div>
      <Field label="Hook pool" hint="one per line, optional" className="sm:col-span-2">
        <Textarea rows={3} value={d.hookText} onChange={(e) => setD({ ...d, hookText: e.target.value })} placeholder={"I can't believe this costs under $30\nThe gadget everyone is buying right now"} />
      </Field>
      <div className="rounded-lg border border-border bg-bg-soft/60 p-4 sm:col-span-2">
        <div className="mb-3 text-[13px] font-medium text-fg/90">Posting goal and anti-spam spacing</div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label="Posts per day"><Input type="number" min={1} max={50} value={d.postsPerDay} onChange={(e) => setD({ ...d, postsPerDay: Number(e.target.value) })} /></Field>
          <Field label="Min gap" hint="min"><Input type="number" min={5} value={d.minGapMinutes} onChange={(e) => setD({ ...d, minGapMinutes: Number(e.target.value) })} /></Field>
          <Field label="Active from"><Input type="time" value={formatMinute(d.activeFrom)} onChange={(e) => setD({ ...d, activeFrom: parseMinute(e.target.value) ?? d.activeFrom })} /></Field>
          <Field label="Until"><Input type="time" value={formatMinute(d.activeTo === 1440 ? 1439 : d.activeTo)} onChange={(e) => setD({ ...d, activeTo: parseMinute(e.target.value) ?? d.activeTo })} /></Field>
          <Field label="Timezone" hint="of the audience">
            <Select value={d.timezone} onChange={(e) => setD({ ...d, timezone: e.target.value })}>
              {[...new Set([d.timezone, ...COMMON_TIMEZONES])].map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Page hashtags" hint="added to every post, shuffled" className="mt-3">
          <Input value={d.tagText} onChange={(e) => setD({ ...d, tagText: e.target.value })} placeholder="#gadgets #homefinds" />
        </Field>
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
        <Button variant="primary" disabled={!d.name.trim() || busy} onClick={async () => { setBusy(true); try { await onSave(d); } finally { setBusy(false); } }}>{saveLabel}</Button>
      </div>
    </div>
  );
}

/** Setarile unei Pagini (pe pagina ei). */
export function PageSettings({ page, templates, workspaces, connected, canHide = false }: { page: EditablePage; templates: Opt[]; workspaces: Opt[]; connected: boolean; canHide?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="space-y-4">
      <PageForm
        connected={connected}
        initial={{ ...page, hookText: page.hookPool.join("\n"), tagText: page.hashtags.join(" ") }}
        templates={templates}
        workspaces={workspaces}
        canHide={canHide}
        onSave={async (d) => {
          try {
            await api(`/api/pages/${page.id}`, { method: "PATCH", json: toPayload(d, canHide) });
            toast("Saved");
            router.refresh();
          } catch (e) {
            toast((e as Error).message, "error");
          }
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-subtle">
        <span>Variant seed {page.variantSalt}: each Page gets its own unique version of every video.</span>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={async () => { await api(`/api/pages/${page.id}`, { method: "PATCH", json: { regenerateSalt: true } }); toast("New seed: this Page's variants change on the next render"); router.refresh(); }}>
            <RefreshCw className="h-3.5 w-3.5" /> New seed
          </Button>
          <Button size="sm" variant="danger" onClick={async () => {
            if (!confirm(`Remove ${page.name}? Its scheduled posts are removed too, and it won't come back when the Meta account syncs.`)) return;
            await api(`/api/pages/${page.id}`, { method: "DELETE" });
            router.push("/pages");
            router.refresh();
          }}><Trash2 className="h-3.5 w-3.5" /> Remove Page</Button>
        </div>
      </div>
    </div>
  );
}

/** Adaugare manuala (fara conectare), pentru platformele care nu au inca API. */
export function AddPageButton({ templates, workspaces, defaultWorkspace = null, openInitially = false, canHide = false }: { templates: Opt[]; workspaces: Opt[]; defaultWorkspace?: string | null; openInitially?: boolean; canHide?: boolean }) {
  const [open, setOpen] = useState(openInitially);
  const [bulk, setBulk] = useState("");
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add manually</Button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="my-10 w-full max-w-3xl rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold">Add a Page manually</h2>
                <p className="text-sm text-muted">For Pages you don&apos;t connect yet. Connected accounts add their Pages automatically.</p>
              </div>
              <button onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-muted hover:bg-card-hover hover:text-fg" aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <PageForm initial={empty(defaultWorkspace)} templates={templates} workspaces={workspaces} saveLabel="Add Page" onCancel={() => setOpen(false)} canHide={canHide}
              onSave={async (d) => {
                try {
                  await api("/api/pages", { method: "POST", json: toPayload(d, canHide) });
                  toast("Page added");
                  setOpen(false);
                  router.refresh();
                } catch (e) {
                  toast((e as Error).message, "error");
                }
              }} />
            <div className="mt-6 border-t border-border pt-5">
              <Field label="Or add several at once" hint="one name per line, all Facebook">
                <Textarea rows={4} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"Page 1\nPage 2\nPage 3"} />
              </Field>
              <div className="mt-2 flex justify-end">
                <Button variant="secondary" size="sm" disabled={!bulk.trim()} onClick={async () => {
                  const names = bulk.split("\n").map((s) => s.trim()).filter(Boolean);
                  for (const name of names) await api("/api/pages", { method: "POST", json: { name, platform: "facebook", workspaceId: defaultWorkspace } });
                  toast(`${names.length} Pages added`);
                  setBulk("");
                  setOpen(false);
                  router.refresh();
                }}>Add list</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
