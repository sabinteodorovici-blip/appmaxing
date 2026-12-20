"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarClock, Check, Loader2, Rocket, Save, Sparkles, Undo2 } from "lucide-react";
import { mergeSpec, type EditOverrides, type HookItem, type TemplateSpec } from "@/lib/template-schema";
import type { VariantParams } from "@/lib/variant";
import type { Word } from "@/lib/types";
import { Preview, type PreviewHandle } from "./preview";
import { HooksPanel } from "./hooks-panel";
import { CaptionStylePanel, CropPanel, ExportPanel, HookStylePanel, LogoPanel, VariationPanel, type PatchFn } from "./style-panels";
import { RenderList, useRenders } from "./renders-panel";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { api, uploadFile } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Tpl = { id: string; name: string; spec: TemplateSpec; isDefault: boolean; workspaceIds?: string[] };
type EditState = {
  id: string;
  name: string;
  templateId: string | null;
  overrides: EditOverrides;
  hooks: HookItem[];
  trimStartMs: number;
  trimEndMs: number | null;
};

const TABS = [
  { id: "hook", label: "Hook" },
  { id: "captions", label: "Captions" },
  { id: "logo", label: "Logo" },
  { id: "crop", label: "Crop" },
  { id: "trim", label: "Trim" },
  { id: "variation", label: "Variants" },
  { id: "export", label: "Export" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export function Editor(props: {
  edit: EditState;
  video: { id: string; title: string; width: number; height: number; durationMs: number; proxyUrl: string | null; thumbUrl: string | null; hasTranscript: boolean };
  words: Word[];
  templates: Tpl[];
  logos: Array<{ id: string; name: string; url: string }>;
  pages: Array<{ id: string; name: string; platform: string; workspaceId?: string | null }>;
  workspaces?: Array<{ id: string; name: string }>;
  workspaceId?: string | null;
}) {
  const [edit, setEdit] = useState(props.edit);
  const [ws, setWs] = useState(props.workspaceId ?? "");
  const [logos, setLogos] = useState(props.logos);
  const [tab, setTab] = useState<Tab>("hook");
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving">("saved");
  const [outMs, setOutMs] = useState(0);
  const [previewPage, setPreviewPage] = useState<string>("master");
  const [variants, setVariants] = useState<Array<{ page: { id: string; name: string }; params: VariantParams }>>([]);
  const [rendering, setRendering] = useState(false);
  const preview = useRef<PreviewHandle>(null);
  const router = useRouter();
  const toast = useToast();
  const { rows, reload } = useRenders(edit.id);

  const tpl = props.templates.find((t) => t.id === edit.templateId) ?? props.templates.find((t) => t.isDefault) ?? props.templates[0];
  const spec = useMemo(() => mergeSpec(tpl.spec, edit.overrides), [tpl, edit.overrides]);
  const overrideCount = Object.values(edit.overrides).reduce((n, o) => n + Object.keys(o ?? {}).length, 0);

  // Salvare automata, la 700 ms dupa ultima modificare.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setSaveState("dirty");
    const t = setTimeout(async () => {
      setSaveState("saving");
      try {
        await api(`/api/edits/${edit.id}`, {
          method: "PATCH",
          json: { name: edit.name, templateId: edit.templateId, overrides: edit.overrides, hooks: edit.hooks.map((h) => ({ ...h, variants: h.variants.map((v) => v.trim()).filter(Boolean) })), trimStartMs: edit.trimStartMs, trimEndMs: edit.trimEndMs },
        });
        setSaveState("saved");
      } catch (e) {
        toast((e as Error).message, "error");
        setSaveState("dirty");
      }
    }, 700);
    return () => clearTimeout(t);
  }, [edit, toast]);

  useEffect(() => {
    if (saveState !== "saved") return;
    api<typeof variants>(`/api/edits/${edit.id}/variants`).then(setVariants, () => {});
  }, [saveState, edit.id]);

  const patch: PatchFn = (section, p) =>
    setEdit((e) => ({ ...e, overrides: { ...e.overrides, [section]: { ...(e.overrides[section] ?? {}), ...p } } }));

  const variant = previewPage === "master" ? null : variants.find((v) => v.page.id === previewPage)?.params ?? null;

  const uploadLogo = async (f: File) => {
    try {
      const a = (await uploadFile(`/api/assets?filename=${encodeURIComponent(f.name)}`, f)) as { id: string; name: string; path: string };
      setLogos((l) => [{ id: a.id, name: a.name, url: `/api/files/${a.path}` }, ...l]);
      patch("logo", { assetId: a.id, enabled: true });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const render = async (pages: null | string[]) => {
    setRendering(true);
    try {
      if (saveState !== "saved") await new Promise((r) => setTimeout(r, 900));
      const r = await api<{ renderIds: string[] }>(`/api/edits/${edit.id}/render`, { method: "POST", json: { pages } });
      toast(pages === null ? "Master render started" : `${r.renderIds.length} variants queued`);
      reload();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setRendering(false);
    }
  };

  const saveAsTemplate = async () => {
    const name = prompt("Name of the new template:", `${tpl.name} + ${edit.name}`.slice(0, 60));
    if (!name) return;
    const t = await api<{ id: string }>("/api/templates", { method: "POST", json: { name, spec } });
    setEdit((e) => ({ ...e, templateId: t.id, overrides: {} }));
    toast("Template saved and applied");
    router.refresh();
  };

  // Doar Paginile din workspace-ul ales (fara workspace ales = toate).
  const wsPages = ws ? props.pages.filter((p) => p.workspaceId === ws) : props.pages;
  const d = props.video.durationMs;
  const sec = (ms: number) => (ms / 1000).toFixed(2);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 max-w-full items-center gap-3">
          <Link href={`/library/${props.video.id}`} className="rounded-lg p-2 text-muted hover:bg-card hover:text-fg"><ArrowLeft className="h-4 w-4" /></Link>
          <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })}
            className="min-w-0 flex-1 rounded-md bg-transparent px-2 py-1 font-display text-xl sm:flex-none font-bold tracking-tight outline-none hover:bg-card focus:bg-card" />
          <span className="flex shrink-0 items-center gap-1 text-xs text-subtle">
            {saveState === "saved" ? <><Check className="h-3.5 w-3.5 text-ok" /> Saved</> : saveState === "saving" ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving</> : "Unsaved changes"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => render(null)} disabled={rendering}><Rocket className="h-4 w-4" /> Render master</Button>
          <Button variant="primary" onClick={() => render(wsPages.map((p) => p.id))} disabled={rendering || wsPages.length === 0}
            title={wsPages.length === 0 ? (ws ? "No active Pages in this workspace" : "Add Pages first") : undefined}>
            <Sparkles className="h-4 w-4" /> Generate for {wsPages.length} Pages
          </Button>
          <LinkButton href={`/composer?editId=${edit.id}`} variant="violet" title="Schedule on Pages (missing renders are made automatically)">
            <CalendarClock className="h-4 w-4" /> Schedule
          </LinkButton>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[400px_1fr]">
        <div>
          <Card className="p-4 md:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-subtle">Preview 9:16</span>
              <Select value={previewPage} onChange={(e) => setPreviewPage(e.target.value)} className="h-8 w-44 min-w-0 text-xs">
                <option value="master">Master (no variation)</option>
                {variants.filter((v) => wsPages.some((p) => p.id === v.page.id)).map((v) => <option key={v.page.id} value={v.page.id}>Variant: {v.page.name}</option>)}
              </Select>
            </div>
            <Preview ref={preview} videoUrl={props.video.proxyUrl} posterUrl={props.video.thumbUrl} srcW={props.video.width} srcH={props.video.height}
              durationMs={d} spec={spec} hooks={edit.hooks} hookTexts={variant?.hookTexts} words={props.words}
              trimStartMs={edit.trimStartMs} trimEndMs={edit.trimEndMs} variant={variant}
              logoUrl={logos.find((l) => l.id === spec.logo.assetId)?.url ?? null} onTime={setOutMs} />
            {variant && (
              <div className="mt-3 flex flex-wrap gap-1 text-[11px]">
                <Badge>zoom {((variant.zoom - 1) * 100).toFixed(1)}%</Badge>
                <Badge>speed {variant.speed}x</Badge>
                <Badge>trim +{variant.trimStartMs}/{variant.trimEndMs} ms</Badge>
                {variant.captionHighlight && <Badge><span className="h-2 w-2 rounded-full" style={{ background: variant.captionHighlight }} /> highlight</Badge>}
                {variant.mirror && <Badge tone="warn">mirrored</Badge>}
              </div>
            )}
            {!props.video.hasTranscript && spec.captions.enabled && (
              <p className="mt-3 rounded-lg border border-warn/30 bg-warn/10 p-2.5 text-xs text-warn">
                The video has no transcript yet, so there are no captions. <Link href={`/library/${props.video.id}`} className="underline">See the transcript</Link>
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-end gap-3 border-b border-border p-4 md:p-5">
              {!!props.workspaces?.length && (
                <Field label="Workspace" className="w-full sm:w-48">
                  <Select value={ws} onChange={(e) => setWs(e.target.value)}>
                    <option value="">All templates</option>
                    {props.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </Select>
                </Field>
              )}
              <Field label="Template" className="w-full sm:w-64">
                <Select value={tpl.id} onChange={(e) => setEdit({ ...edit, templateId: e.target.value })}>
                  {props.templates
                    .filter((t) => t.id === tpl.id || !ws || !t.workspaceIds?.length || t.workspaceIds.includes(ws))
                    .map((t) => <option key={t.id} value={t.id}>{t.name}{t.isDefault ? " (default)" : ""}</option>)}
                </Select>
              </Field>
              {overrideCount > 0 && (
                <>
                  <Badge tone="violet">{overrideCount} changes from the template</Badge>
                  <Button size="sm" variant="ghost" onClick={() => setEdit({ ...edit, overrides: {} })}><Undo2 className="h-3.5 w-3.5" /> Reset</Button>
                  <Button size="sm" variant="ghost" onClick={saveAsTemplate}><Save className="h-3.5 w-3.5" /> Save as template</Button>
                </>
              )}
            </div>
            <div className="flex gap-1 overflow-x-auto border-b border-border px-3">
              {TABS.map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className={cn("relative whitespace-nowrap px-3 py-3 text-sm transition", tab === t.id ? "text-fg" : "text-muted hover:text-fg")}>
                  {t.label}
                  {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-volt" />}
                </button>
              ))}
            </div>
            <div className="grid gap-8 p-4 md:p-5 lg:grid-cols-2">
              {tab === "hook" && (
                <>
                  <HooksPanel hooks={edit.hooks} onChange={(hooks) => setEdit({ ...edit, hooks })} currentMs={outMs} durationMs={d} />
                  <HookStylePanel spec={spec} patch={patch} />
                </>
              )}
              {tab === "captions" && (
                <>
                  <CaptionStylePanel spec={spec} patch={patch} />
                  <div className="text-sm text-muted">
                    <p>Captions come from the Whisper transcript. Fix wrong words on the video&apos;s page.</p>
                    <Link href={`/library/${props.video.id}`} className="mt-2 inline-block text-volt hover:underline">Edit the transcript</Link>
                    <p className="mt-4 text-xs text-subtle">Highlight colors per Page are picked from the template palette: {spec.captions.highlightPalette.join(", ")}.</p>
                  </div>
                </>
              )}
              {tab === "logo" && <LogoPanel spec={spec} patch={patch} logos={logos} onUpload={uploadLogo} />}
              {tab === "crop" && <CropPanel spec={spec} patch={patch} />}
              {tab === "trim" && (
                <div className="space-y-4 lg:col-span-2">
                  <p className="text-sm text-muted">Trim the start and end of the clip. Source duration: {sec(d)}s.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Starts at (s)" hint={sec(edit.trimStartMs)}>
                      <input type="range" min={0} max={Math.max(0, (edit.trimEndMs ?? d) - 500)} step={10} value={edit.trimStartMs} className="w-full"
                        onChange={(e) => setEdit({ ...edit, trimStartMs: Number(e.target.value) })} />
                    </Field>
                    <Field label="Ends at (s)" hint={sec(edit.trimEndMs ?? d)}>
                      <input type="range" min={edit.trimStartMs + 500} max={d} step={10} value={edit.trimEndMs ?? d} className="w-full"
                        onChange={(e) => setEdit({ ...edit, trimEndMs: Number(e.target.value) >= d ? null : Number(e.target.value) })} />
                    </Field>
                  </div>
                  <p className="text-xs text-subtle">Final duration: {sec((edit.trimEndMs ?? d) - edit.trimStartMs)}s. Hooks are timed from the new start.</p>
                </div>
              )}
              {tab === "variation" && (
                <>
                  <VariationPanel spec={spec} patch={patch} />
                  <div>
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-subtle">What each Page gets</div>
                    {variants.length === 0 ? (
                      <p className="text-sm text-muted">You have no active Pages. <Link href="/pages" className="text-volt hover:underline">Add Pages</Link></p>
                    ) : (
                      <ul className="max-h-[360px] space-y-1.5 overflow-y-auto pr-1">
                        {variants.map((v) => (
                          <li key={v.page.id} className="rounded-lg border border-border bg-bg-soft px-3 py-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-fg">{v.page.name}</span>
                              <button className="text-volt hover:underline" onClick={() => setPreviewPage(v.page.id)}>Preview</button>
                            </div>
                            <div className="mt-1 truncate text-muted">&ldquo;{Object.values(v.params.hookTexts)[0] ?? ""}&rdquo;</div>
                            <div className="mt-1 text-subtle">zoom +{((v.params.zoom - 1) * 100).toFixed(1)}% · {v.params.speed}x · trim {v.params.trimStartMs}/{v.params.trimEndMs}ms{v.params.mirror ? " · mirrored" : ""}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              )}
              {tab === "export" && <ExportPanel spec={spec} patch={patch} />}
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display font-semibold">Renders for this edit</h3>
              <span className="text-xs text-subtle">1080x1920 · H.264 · AAC</span>
            </div>
            <RenderList rows={rows} reload={reload} editName={edit.name} />
          </Card>
        </div>
      </div>
    </div>
  );
}
