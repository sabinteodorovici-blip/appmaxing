"use client";
import type { TemplateSpec } from "@/lib/template-schema";
import { FONT_NAMES } from "@/lib/fonts";
import { ColorInput, Field, Segmented, Select, Slider, Switch } from "@/components/ui/form";

export type Section = keyof TemplateSpec;
export type PatchFn = <K extends Section>(section: K, patch: Partial<TemplateSpec[K]>) => void;

const pct = (v: number) => `${Math.round(v * 100)}%`;

function FontSelect({ value, onChange }: { value: string; onChange: (v: (typeof FONT_NAMES)[number]) => void }) {
  return (
    <Field label="Font">
      <Select value={value} onChange={(e) => onChange(e.target.value as (typeof FONT_NAMES)[number])} style={{ fontFamily: `"${value}"` }}>
        {FONT_NAMES.map((f) => <option key={f} value={f} style={{ fontFamily: `"${f}"` }}>{f}</option>)}
      </Select>
    </Field>
  );
}

export function HookStylePanel({ spec, patch }: { spec: TemplateSpec; patch: PatchFn }) {
  const h = spec.hook;
  const set = (p: Partial<TemplateSpec["hook"]>) => patch("hook", p);
  return (
    <div className="space-y-4">
      <Switch checked={h.enabled} onChange={(enabled) => set({ enabled })} label="Afiseaza hook-ul" />
      <div className="grid grid-cols-2 gap-3">
        <FontSelect value={h.font} onChange={(font) => set({ font })} />
        <Field label="Animatie">
          <Select value={h.animation} onChange={(e) => set({ animation: e.target.value as typeof h.animation })}>
            <option value="pop">Pop</option><option value="slide">Slide sus</option><option value="fade">Fade</option><option value="none">Fara</option>
          </Select>
        </Field>
      </div>
      <Slider label="Marime" min={30} max={180} value={h.size} onChange={(size) => set({ size })} />
      <Slider label="Pozitie verticala" min={0.05} max={0.95} step={0.01} value={h.y} onChange={(y) => set({ y })} format={pct} />
      <Slider label="Latime maxima" min={50} max={100} value={h.maxWidthPct} onChange={(maxWidthPct) => set({ maxWidthPct })} format={(v) => `${v}%`} />
      <div className="grid grid-cols-2 gap-3">
        <ColorInput label="Culoare text" value={h.color} onChange={(color) => set({ color })} />
        {!h.box && <ColorInput label="Contur" value={h.outlineColor} onChange={(outlineColor) => set({ outlineColor })} />}
        {h.box && <ColorInput label="Fundal pastila" value={h.boxColor} onChange={(boxColor) => set({ boxColor })} />}
      </div>
      {!h.box && <Slider label="Grosime contur" min={0} max={14} value={h.outlineWidth} onChange={(outlineWidth) => set({ outlineWidth })} />}
      {h.box && (
        <>
          <Slider label="Opacitate pastila" min={0.2} max={1} step={0.05} value={h.boxOpacity} onChange={(boxOpacity) => set({ boxOpacity })} format={pct} />
          <Slider label="Spatiu interior" min={6} max={50} value={h.boxPadding} onChange={(boxPadding) => set({ boxPadding })} />
        </>
      )}
      <div className="flex flex-wrap gap-5">
        <Switch checked={h.box} onChange={(box) => set({ box })} label="Fundal tip pastila" />
        <Switch checked={h.uppercase} onChange={(uppercase) => set({ uppercase })} label="MAJUSCULE" />
      </div>
    </div>
  );
}

export function CaptionStylePanel({ spec, patch }: { spec: TemplateSpec; patch: PatchFn }) {
  const c = spec.captions;
  const set = (p: Partial<TemplateSpec["captions"]>) => patch("captions", p);
  return (
    <div className="space-y-4">
      <Switch checked={c.enabled} onChange={(enabled) => set({ enabled })} label="Afiseaza subtitrarile" />
      <FontSelect value={c.font} onChange={(font) => set({ font })} />
      <Slider label="Marime" min={30} max={140} value={c.size} onChange={(size) => set({ size })} />
      <Slider label="Pozitie verticala" min={0.05} max={0.95} step={0.01} value={c.y} onChange={(y) => set({ y })} format={pct} />
      <div className="grid grid-cols-2 gap-3">
        <Slider label="Cuvinte pe linie" min={1} max={6} value={c.maxWords} onChange={(maxWords) => set({ maxWords })} />
        <Slider label="Durata max linie" min={600} max={3000} step={100} value={c.maxLineMs} onChange={(maxLineMs) => set({ maxLineMs })} format={(v) => `${(v / 1000).toFixed(1)}s`} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <ColorInput label="Text" value={c.color} onChange={(color) => set({ color })} />
        <ColorInput label="Cuvant activ" value={c.highlightColor} onChange={(highlightColor) => set({ highlightColor })} />
        <ColorInput label="Contur" value={c.outlineColor} onChange={(outlineColor) => set({ outlineColor })} />
      </div>
      <Slider label="Grosime contur" min={0} max={12} value={c.outlineWidth} onChange={(outlineWidth) => set({ outlineWidth })} />
      <div className="flex flex-wrap gap-5">
        <Switch checked={c.uppercase} onChange={(uppercase) => set({ uppercase })} label="MAJUSCULE" />
        <Switch checked={c.pop} onChange={(pop) => set({ pop })} label="Pop la fiecare linie" />
      </div>
    </div>
  );
}

export function CropPanel({ spec, patch }: { spec: TemplateSpec; patch: PatchFn }) {
  const c = spec.crop;
  const set = (p: Partial<TemplateSpec["crop"]>) => patch("crop", p);
  return (
    <div className="space-y-4">
      <Segmented value={c.mode} onChange={(mode) => set({ mode })}
        options={[{ value: "center", label: "Crop 9:16" }, { value: "blurpad", label: "Fundal blurat" }]} />
      <p className="text-xs text-muted">
        {c.mode === "center" ? "Taie din video o zona verticala. Muta zona cu sliderele." : "Pastreaza tot cadrul, cu fundal blurat sus si jos. Bun pentru clipuri orizontale."}
      </p>
      <Slider label="Zoom" min={1} max={2.5} step={0.01} value={c.zoom} onChange={(zoom) => set({ zoom })} format={(v) => `${v.toFixed(2)}x`} />
      <Slider label="Stanga / dreapta" min={-1} max={1} step={0.01} value={c.offsetX} onChange={(offsetX) => set({ offsetX })} format={(v) => v.toFixed(2)} />
      <Slider label="Sus / jos" min={-1} max={1} step={0.01} value={c.offsetY} onChange={(offsetY) => set({ offsetY })} format={(v) => v.toFixed(2)} />
    </div>
  );
}

export function LogoPanel({ spec, patch, logos, onUpload }: {
  spec: TemplateSpec; patch: PatchFn; logos: Array<{ id: string; name: string; url: string }>; onUpload: (f: File) => void;
}) {
  const l = spec.logo;
  const set = (p: Partial<TemplateSpec["logo"]>) => patch("logo", p);
  return (
    <div className="space-y-4">
      <Switch checked={l.enabled} onChange={(enabled) => set({ enabled })} label="Afiseaza logo / watermark" />
      <div className="grid grid-cols-4 gap-2">
        {logos.map((a) => (
          <button key={a.id} onClick={() => set({ assetId: a.id, enabled: true })}
            className={`flex aspect-square items-center justify-center rounded-lg border bg-[repeating-conic-gradient(#1b1e27_0_25%,#12131a_0_50%)] bg-[length:12px_12px] p-2 ${l.assetId === a.id ? "border-volt ring-2 ring-volt/30" : "border-border"}`}>
            <img src={a.url} alt={a.name} className="max-h-full max-w-full" />
          </button>
        ))}
        <label className="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border-strong text-center text-[11px] text-muted hover:border-volt/50 hover:text-fg">
          + PNG
          <input type="file" accept="image/png,image/webp,image/jpeg" className="hidden" onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])} />
        </label>
      </div>
      <Field label="Colt">
        <Segmented value={l.corner} onChange={(corner) => set({ corner })}
          options={[{ value: "tl", label: "Stanga sus" }, { value: "tr", label: "Dreapta sus" }, { value: "bl", label: "Stanga jos" }, { value: "br", label: "Dreapta jos" }]} />
      </Field>
      <Slider label="Marime" min={4} max={50} value={l.sizePct} onChange={(sizePct) => set({ sizePct })} format={(v) => `${v}% din latime`} />
      <Slider label="Opacitate" min={0.1} max={1} step={0.05} value={l.opacity} onChange={(opacity) => set({ opacity })} format={pct} />
      <Slider label="Margine" min={0} max={200} value={l.margin} onChange={(margin) => set({ margin })} format={(v) => `${v}px`} />
    </div>
  );
}

export function VariationPanel({ spec, patch }: { spec: TemplateSpec; patch: PatchFn }) {
  const v = spec.variation;
  const set = (p: Partial<TemplateSpec["variation"]>) => patch("variation", p);
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">Cat de mult difera variantele intre Pagini. Valorile mici raman invizibile pentru om, dar fac fiecare fisier unic.</p>
      <Slider label="Zoom maxim" min={1} max={1.12} step={0.005} value={v.zoomMax} onChange={(zoomMax) => set({ zoomMax })} format={(x) => `${((x - 1) * 100).toFixed(1)}%`} />
      <Slider label="Variatie viteza" min={0} max={0.08} step={0.005} value={v.speedDelta} onChange={(speedDelta) => set({ speedDelta })} format={(x) => `±${(x * 100).toFixed(1)}%`} />
      <Slider label="Variatie culoare" min={0} max={0.08} step={0.005} value={v.colorJitter} onChange={(colorJitter) => set({ colorJitter })} format={(x) => `±${(x * 100).toFixed(1)}%`} />
      <Slider label="Trim aleator" min={0} max={1000} step={50} value={v.trimMaxMs} onChange={(trimMaxMs) => set({ trimMaxMs })} format={(x) => `0 la ${x} ms`} />
      <div className="flex flex-wrap gap-5">
        <Switch checked={v.rotateCaptionColor} onChange={(rotateCaptionColor) => set({ rotateCaptionColor })} label="Alta culoare de highlight per Pagina" />
        <Switch checked={v.allowMirror} onChange={(allowMirror) => set({ allowMirror })} label="Permite oglindire" />
      </div>
      {v.allowMirror && <p className="text-xs text-warn">Oglindirea se aplica doar Paginilor care o permit si inverseaza orice text filmat in video.</p>}
    </div>
  );
}

export function ExportPanel({ spec, patch }: { spec: TemplateSpec; patch: PatchFn }) {
  const x = spec.export;
  const set = (p: Partial<TemplateSpec["export"]>) => patch("export", p);
  return (
    <div className="space-y-4">
      <Slider label="Calitate (CRF, mai mic = mai bun)" min={16} max={28} value={x.crf} onChange={(crf) => set({ crf })} />
      <Field label="Cadre pe secunda">
        <Segmented value={String(x.fps) as "24" | "25" | "30" | "60"} onChange={(v) => set({ fps: Number(v) })}
          options={[{ value: "24", label: "24" }, { value: "25", label: "25" }, { value: "30", label: "30" }, { value: "60", label: "60" }]} />
      </Field>
      <Slider label="Bitrate audio" min={96} max={320} step={32} value={x.audioBitrateK} onChange={(audioBitrateK) => set({ audioBitrateK })} format={(v) => `${v}k`} />
      <Switch checked={x.loudnorm} onChange={(loudnorm) => set({ loudnorm })} label="Normalizeaza volumul (-14 LUFS)" />
    </div>
  );
}
