"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { PlatformBadge } from "@/components/ui/badge";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { COMMON_TIMEZONES, formatMinute, parseMinute } from "@/lib/timezone";
import { parseTags } from "@/lib/caption-variant";
import { TokenBadge } from "@/components/meta/connections";

type Page = {
  id: string; name: string; platform: string; handle: string | null; defaultTemplateId: string | null;
  hookPool: string[]; allowMirror: boolean; active: boolean; variantSalt: string;
  postsPerDay: number; minGapMinutes: number; activeFrom: number; activeTo: number; timezone: string; hashtags: string[];
  externalId?: string | null; avatarUrl?: string | null; tokenStatus?: string;
};
type Draft = Pick<Page, "name" | "platform" | "handle" | "defaultTemplateId" | "hookPool" | "allowMirror" | "active"
  | "postsPerDay" | "minGapMinutes" | "activeFrom" | "activeTo" | "timezone" | "hashtags"> & { hookText: string; tagText: string };

const empty: Draft = {
  name: "", platform: "facebook", handle: "", defaultTemplateId: null, hookPool: [], allowMirror: false, active: true, hookText: "",
  postsPerDay: 3, minGapMinutes: 150, activeFrom: 480, activeTo: 1320, timezone: "Europe/Bucharest", hashtags: [], tagText: "",
};

function PageForm({ initial, templates, onSave, onCancel }: {
  initial: Draft; templates: Array<{ id: string; name: string }>; onSave: (d: Draft) => Promise<void>; onCancel?: () => void;
}) {
  const [d, setD] = useState(initial);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Nume Pagina"><Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="ex. Gadgets Daily" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Platforma">
          <Select value={d.platform} onChange={(e) => setD({ ...d, platform: e.target.value })}>
            <option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="youtube">YouTube</option><option value="tiktok">TikTok</option>
          </Select>
        </Field>
        <Field label="Handle / ID"><Input value={d.handle ?? ""} onChange={(e) => setD({ ...d, handle: e.target.value })} placeholder="@pagina" /></Field>
      </div>
      <Field label="Template implicit" hint="folosit cand editul nu are template ales">
        <Select value={d.defaultTemplateId ?? ""} onChange={(e) => setD({ ...d, defaultTemplateId: e.target.value || null })}>
          <option value="">Template-ul editului</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </Field>
      <div className="flex flex-wrap items-end gap-5 pb-2">
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label="Activa" />
        <Switch checked={d.allowMirror} onChange={(allowMirror) => setD({ ...d, allowMirror })} label="Permite oglindire" />
      </div>
      <Field label="Pool de hook-uri" hint="unul pe linie, optional" className="sm:col-span-2">
        <Textarea rows={3} value={d.hookText} onChange={(e) => setD({ ...d, hookText: e.target.value })} placeholder={"I can't believe this costs under $30\nThe gadget everyone is buying right now"} />
      </Field>
      <div className="rounded-lg border border-border bg-bg-soft/60 p-4 sm:col-span-2">
        <div className="mb-3 text-[13px] font-medium text-fg/90">Programare anti-spam</div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label="Postari / zi"><Input type="number" min={1} max={50} value={d.postsPerDay} onChange={(e) => setD({ ...d, postsPerDay: Number(e.target.value) })} /></Field>
          <Field label="Pauza minima" hint="min"><Input type="number" min={5} value={d.minGapMinutes} onChange={(e) => setD({ ...d, minGapMinutes: Number(e.target.value) })} /></Field>
          <Field label="Activ de la"><Input type="time" value={formatMinute(d.activeFrom)} onChange={(e) => setD({ ...d, activeFrom: parseMinute(e.target.value) ?? d.activeFrom })} /></Field>
          <Field label="Pana la"><Input type="time" value={formatMinute(d.activeTo === 1440 ? 1439 : d.activeTo)} onChange={(e) => setD({ ...d, activeTo: parseMinute(e.target.value) ?? d.activeTo })} /></Field>
          <Field label="Fus orar" hint="al publicului">
            <Select value={d.timezone} onChange={(e) => setD({ ...d, timezone: e.target.value })}>
              {[...new Set([d.timezone, ...COMMON_TIMEZONES])].map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Hashtag-uri ale Paginii" hint="adaugate la fiecare postare, amestecate" className="mt-3">
          <Input value={d.tagText} onChange={(e) => setD({ ...d, tagText: e.target.value })} placeholder="#gadgets #homefinds" />
        </Field>
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        {onCancel && <Button variant="ghost" onClick={onCancel}>Renunta</Button>}
        <Button variant="primary" disabled={!d.name.trim()} onClick={() => onSave(d)}>Salveaza</Button>
      </div>
    </div>
  );
}

export function PagesManager({ pages, templates }: { pages: Page[]; templates: Array<{ id: string; name: string }> }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(pages.length === 0);
  const [bulk, setBulk] = useState("");
  const router = useRouter();
  const toast = useToast();
  const toPayload = (d: Draft) => ({
    ...d,
    hookPool: d.hookText.split("\n").map((s) => s.trim()).filter(Boolean),
    hashtags: parseTags(d.tagText),
    hookText: undefined,
    tagText: undefined,
  });

  const addBulk = async () => {
    const names = bulk.split("\n").map((s) => s.trim()).filter(Boolean);
    for (const name of names) await api("/api/pages", { method: "POST", json: { name, platform: "facebook" } });
    toast(`${names.length} Pagini adaugate`);
    setBulk("");
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {adding ? (
        <Card className="p-5">
          <h3 className="mb-4 font-display font-semibold">Pagina noua</h3>
          <PageForm initial={empty} templates={templates} onCancel={pages.length ? () => setAdding(false) : undefined}
            onSave={async (d) => {
              try {
                await api("/api/pages", { method: "POST", json: toPayload(d) });
                toast("Pagina adaugata");
                setAdding(false);
                router.refresh();
              } catch (e) {
                toast((e as Error).message, "error");
              }
            }} />
          <div className="mt-6 border-t border-border pt-5">
            <Field label="Sau adauga mai multe deodata" hint="cate un nume pe linie, toate Facebook">
              <Textarea rows={4} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"Pagina 1\nPagina 2\nPagina 3"} />
            </Field>
            <div className="mt-2 flex justify-end"><Button variant="secondary" size="sm" disabled={!bulk.trim()} onClick={addBulk}>Adauga lista</Button></div>
          </div>
        </Card>
      ) : (
        <Button variant="primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Adauga Pagina</Button>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {pages.map((p) =>
          editing === p.id ? (
            <Card key={p.id} className="p-5 lg:col-span-2">
              <PageForm initial={{ name: p.name, platform: p.platform, handle: p.handle, defaultTemplateId: p.defaultTemplateId, hookPool: p.hookPool, allowMirror: p.allowMirror, active: p.active, hookText: p.hookPool.join("\n"),
                postsPerDay: p.postsPerDay, minGapMinutes: p.minGapMinutes, activeFrom: p.activeFrom, activeTo: p.activeTo, timezone: p.timezone, hashtags: p.hashtags, tagText: p.hashtags.join(" ") }} templates={templates} onCancel={() => setEditing(null)}
                onSave={async (d) => {
                  await api(`/api/pages/${p.id}`, { method: "PATCH", json: toPayload(d) });
                  setEditing(null);
                  router.refresh();
                }} />
            </Card>
          ) : (
            <Card key={p.id} className={`flex items-start justify-between gap-3 p-4 ${p.active ? "" : "opacity-50"}`}>
              <div className="flex min-w-0 items-start gap-3">
                {p.avatarUrl && <img src={p.avatarUrl} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />}
                <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{p.name}</span>
                  <PlatformBadge platform={p.platform} />
                  {(p.platform === "facebook" || p.platform === "instagram") && <TokenBadge status={p.tokenStatus ?? "none"} />}
                </div>
                <div className="mt-1 text-xs text-subtle">
                  {p.handle || "fara handle"} · {p.hookPool.length} hook-uri in pool · seed {p.variantSalt}
                  <br />
                  {p.postsPerDay}/zi · pauza {p.minGapMinutes} min · {formatMinute(p.activeFrom)}-{formatMinute(p.activeTo)} {p.timezone}
                  {p.defaultTemplateId && ` · ${templates.find((t) => t.id === p.defaultTemplateId)?.name ?? ""}`}
                </div>
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEditing(p.id)}>Editeaza</Button>
                <Button size="icon" variant="ghost" title="Seed nou: variantele acestei Pagini se schimba la urmatoarea randare"
                  onClick={async () => { await api(`/api/pages/${p.id}`, { method: "PATCH", json: { regenerateSalt: true } }); toast("Seed nou generat"); router.refresh(); }}>
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" onClick={async () => {
                  if (!confirm(`Stergi Pagina ${p.name}?`)) return;
                  await api(`/api/pages/${p.id}`, { method: "DELETE" });
                  router.refresh();
                }}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </Card>
          ),
        )}
      </div>
    </div>
  );
}
