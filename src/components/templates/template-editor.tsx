"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, Loader2, Star, Trash2 } from "lucide-react";
import type { TemplateSpec } from "@/lib/template-schema";
import type { Word } from "@/lib/types";
import { Preview } from "@/components/editor/preview";
import { CaptionStylePanel, CropPanel, ExportPanel, HookStylePanel, LogoPanel, VariationPanel, type PatchFn } from "@/components/editor/style-panels";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { api, uploadFile } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Sample = { id: string; title: string; width: number; height: number; durationMs: number; proxyUrl: string | null; thumbUrl: string | null; words: Word[] };
const TABS = ["hook", "captions", "logo", "crop", "variation", "export"] as const;
const LABEL: Record<(typeof TABS)[number], string> = { hook: "Hook", captions: "Subtitrari", logo: "Logo", crop: "Crop", variation: "Variante", export: "Export" };

export function TemplateEditor({ template, samples, logos: initialLogos }: {
  template: { id: string; name: string; spec: TemplateSpec; isDefault: boolean };
  samples: Sample[];
  logos: Array<{ id: string; name: string; url: string }>;
}) {
  const [name, setName] = useState(template.name);
  const [spec, setSpec] = useState(template.spec);
  const [logos, setLogos] = useState(initialLogos);
  const [tab, setTab] = useState<(typeof TABS)[number]>("hook");
  const [sampleId, setSampleId] = useState(samples[0]?.id ?? "");
  const [state, setState] = useState<"saved" | "saving" | "dirty">("saved");
  const router = useRouter();
  const toast = useToast();
  const sample = samples.find((s) => s.id === sampleId);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setState("dirty");
    const t = setTimeout(async () => {
      setState("saving");
      try {
        await api(`/api/templates/${template.id}`, { method: "PATCH", json: { name, spec } });
        setState("saved");
      } catch (e) {
        toast((e as Error).message, "error");
      }
    }, 700);
    return () => clearTimeout(t);
  }, [name, spec, template.id, toast]);

  const patch: PatchFn = (section, p) => setSpec((s) => ({ ...s, [section]: { ...s[section], ...p } }));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/templates" className="rounded-lg p-2 text-muted hover:bg-card hover:text-fg"><ArrowLeft className="h-4 w-4" /></Link>
          <input value={name} onChange={(e) => setName(e.target.value)} className="rounded-md bg-transparent px-2 py-1 font-display text-xl font-bold outline-none hover:bg-card focus:bg-card" />
          <span className="flex items-center gap-1 text-xs text-subtle">
            {state === "saved" ? <><Check className="h-3.5 w-3.5 text-ok" /> Salvat</> : state === "saving" ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Salvez</> : "Modificari nesalvate"}
          </span>
        </div>
        <div className="flex gap-2">
          {!template.isDefault && (
            <Button variant="secondary" onClick={async () => { await api(`/api/templates/${template.id}`, { method: "PATCH", json: { isDefault: true } }); toast("Template implicit setat"); router.refresh(); }}>
              <Star className="h-4 w-4" /> Seteaza implicit
            </Button>
          )}
          <Button variant="danger" onClick={async () => {
            if (!confirm("Stergi template-ul? Editurile care il folosesc trec pe template-ul implicit.")) return;
            await api(`/api/templates/${template.id}`, { method: "DELETE" });
            router.push("/templates");
            router.refresh();
          }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[400px_1fr]">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">Clip de proba</span>
            <Select value={sampleId} onChange={(e) => setSampleId(e.target.value)} className="h-8 w-48 text-xs">
              {samples.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </Select>
          </div>
          {sample ? (
            <Preview key={sample.id} videoUrl={sample.proxyUrl} posterUrl={sample.thumbUrl} srcW={sample.width} srcH={sample.height} durationMs={sample.durationMs}
              spec={spec} hooks={[{ id: "h1", text: "This changed my whole routine", variants: [], startMs: 0, endMs: null }]} words={sample.words}
              trimStartMs={0} trimEndMs={null} logoUrl={logos.find((l) => l.id === spec.logo.assetId)?.url ?? null} />
          ) : (
            <p className="text-sm text-muted">Importa un video in Biblioteca ca sa vezi template-ul pe un clip real.</p>
          )}
        </Card>
        <Card>
          <div className="flex gap-1 overflow-x-auto border-b border-border px-3">
            {TABS.map((t) => (
              <button key={t} onClick={() => setTab(t)} className={cn("relative px-3 py-3 text-sm", tab === t ? "text-fg" : "text-muted hover:text-fg")}>
                {LABEL[t]}{tab === t && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-volt" />}
              </button>
            ))}
          </div>
          <div className="max-w-xl p-5">
            {tab === "hook" && <HookStylePanel spec={spec} patch={patch} />}
            {tab === "captions" && <CaptionStylePanel spec={spec} patch={patch} />}
            {tab === "logo" && (
              <LogoPanel spec={spec} patch={patch} logos={logos} onUpload={async (f) => {
                const a = (await uploadFile(`/api/assets?filename=${encodeURIComponent(f.name)}`, f)) as { id: string; name: string; path: string };
                setLogos((l) => [{ id: a.id, name: a.name, url: `/api/files/${a.path}` }, ...l]);
                patch("logo", { assetId: a.id, enabled: true });
              }} />
            )}
            {tab === "crop" && <CropPanel spec={spec} patch={patch} />}
            {tab === "variation" && <VariationPanel spec={spec} patch={patch} />}
            {tab === "export" && <ExportPanel spec={spec} patch={patch} />}
          </div>
        </Card>
      </div>
    </div>
  );
}
