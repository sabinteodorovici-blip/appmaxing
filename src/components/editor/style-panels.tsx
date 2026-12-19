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
      <Switch checked={h.enabled} onChange={(enabled) => set({ enabled })} label="Show the hook" />
      <div className="grid grid-cols-2 gap-3">
        <FontSelect value={h.font} onChange={(font) => set({ font })} />
        <Field label="Animation">
          <Select value={h.animation} onChange={(e) => set({ animation: e.target.value as typeof h.animation })}>
            <option value="pop">Pop</option><option value="slide">Slide up</option><option value="fade">Fade</option><option value="none">None</option>
          </Select>
        </Field>
      </div>
      <Slider label="Size" min={30} max={180} value={h.size} onChange={(size) => set({ size })} />
      <Slider label="Vertical position" min={0.05} max={0.95} step={0.01} value={h.y} onChange={(y) => set({ y })} format={pct} />
      <Slider label="Max width" min={50} max={100} value={h.maxWidthPct} onChange={(maxWidthPct) => set({ maxWidthPct })} format={(v) => `${v}%`} />
      <div className="grid grid-cols-2 gap-3">
        <ColorInput label="Text color" value={h.color} onChange={(color) => set({ color })} />
        {!h.box && <ColorInput label="Outline" value={h.outlineColor} onChange={(outlineColor) => set({ outlineColor })} />}
        {h.box && <ColorInput label="Pill background" value={h.boxColor} onChange={(boxColor) => set({ boxColor })} />}
      </div>
      {!h.box && <Slider label="Outline width" min={0} max={14} value={h.outlineWidth} onChange={(outlineWidth) => set({ outlineWidth })} />}
      {h.box && (
        <>
          <Slider label="Pill opacity" min={0.2} max={1} step={0.05} value={h.boxOpacity} onChange={(boxOpacity) => set({ boxOpacity })} format={pct} />
          <Slider label="Padding" min={6} max={50} value={h.boxPadding} onChange={(boxPadding) => set({ boxPadding })} />
        </>
      )}
      <div className="flex flex-wrap gap-5">
        <Switch checked={h.box} onChange={(box) => set({ box })} label="Pill background" />
        <Switch checked={h.uppercase} onChange={(uppercase) => set({ uppercase })} label="UPPERCASE" />
      </div>
    </div>
  );
}

export function CaptionStylePanel({ spec, patch }: { spec: TemplateSpec; patch: PatchFn }) {
  const c = spec.captions;
  const set = (p: Partial<TemplateSpec["captions"]>) => patch("captions", p);
  return (
    <div className="space-y-4">
      <Switch checked={c.enabled} onChange={(enabled) => set({ enabled })} label="Show captions" />
      <FontSelect value={c.font} onChange={(font) => set({ font })} />
      <Slider label="Size" min={30} max={140} value={c.size} onChange={(size) => set({ size })} />
      <Slider label="Vertical position" min={0.05} max={0.95} step={0.01} value={c.y} onChange={(y) => set({ y })} format={pct} />
      <div className="grid grid-cols-2 gap-3">
        <Slider label="Words per line" min={1} max={6} value={c.maxWords} onChange={(maxWords) => set({ maxWords })} />
        <Slider label="Max line duration" min={600} max={3000} step={100} value={c.maxLineMs} onChange={(maxLineMs) => set({ maxLineMs })} format={(v) => `${(v / 1000).toFixed(1)}s`} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <ColorInput label="Text" value={c.color} onChange={(color) => set({ color })} />
        <ColorInput label="Active word" value={c.highlightColor} onChange={(highlightColor) => set({ highlightColor })} />
        <ColorInput label="Outline" value={c.outlineColor} onChange={(outlineColor) => set({ outlineColor })} />
      </div>
      <Slider label="Outline width" min={0} max={12} value={c.outlineWidth} onChange={(outlineWidth) => set({ outlineWidth })} />
      <div className="flex flex-wrap gap-5">
        <Switch checked={c.uppercase} onChange={(uppercase) => set({ uppercase })} label="UPPERCASE" />
        <Switch checked={c.pop} onChange={(pop) => set({ pop })} label="Pop on every line" />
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
        options={[{ value: "center", label: "Crop 9:16" }, { value: "blurpad", label: "Blurred background" }]} />
      <p className="text-xs text-muted">
        {c.mode === "center" ? "Cuts a vertical area out of the video. Move it with the sliders." : "Keeps the whole frame, with a blurred background above and below. Good for horizontal clips."}
      </p>
      <Slider label="Zoom" min={1} max={2.5} step={0.01} value={c.zoom} onChange={(zoom) => set({ zoom })} format={(v) => `${v.toFixed(2)}x`} />
      <Slider label="Left / right" min={-1} max={1} step={0.01} value={c.offsetX} onChange={(offsetX) => set({ offsetX })} format={(v) => v.toFixed(2)} />
      <Slider label="Up / down" min={-1} max={1} step={0.01} value={c.offsetY} onChange={(offsetY) => set({ offsetY })} format={(v) => v.toFixed(2)} />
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
      <Switch checked={l.enabled} onChange={(enabled) => set({ enabled })} label="Show logo / watermark" />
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
      <Field label="Corner">
        <Segmented value={l.corner} onChange={(corner) => set({ corner })}
          options={[{ value: "tl", label: "Top left" }, { value: "tr", label: "Top right" }, { value: "bl", label: "Bottom left" }, { value: "br", label: "Bottom right" }]} />
      </Field>
      <Slider label="Size" min={4} max={50} value={l.sizePct} onChange={(sizePct) => set({ sizePct })} format={(v) => `${v}% of width`} />
      <Slider label="Opacity" min={0.1} max={1} step={0.05} value={l.opacity} onChange={(opacity) => set({ opacity })} format={pct} />
      <Slider label="Margin" min={0} max={200} value={l.margin} onChange={(margin) => set({ margin })} format={(v) => `${v}px`} />
    </div>
  );
}

export function VariationPanel({ spec, patch }: { spec: TemplateSpec; patch: PatchFn }) {
  const v = spec.variation;
  const set = (p: Partial<TemplateSpec["variation"]>) => patch("variation", p);
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted">How much the variants differ between Pages. Small values stay invisible to people but make every file unique.</p>
      <Slider label="Max zoom" min={1} max={1.12} step={0.005} value={v.zoomMax} onChange={(zoomMax) => set({ zoomMax })} format={(x) => `${((x - 1) * 100).toFixed(1)}%`} />
      <Slider label="Speed variation" min={0} max={0.08} step={0.005} value={v.speedDelta} onChange={(speedDelta) => set({ speedDelta })} format={(x) => `±${(x * 100).toFixed(1)}%`} />
      <Slider label="Color variation" min={0} max={0.08} step={0.005} value={v.colorJitter} onChange={(colorJitter) => set({ colorJitter })} format={(x) => `±${(x * 100).toFixed(1)}%`} />
      <Slider label="Random trim" min={0} max={1000} step={50} value={v.trimMaxMs} onChange={(trimMaxMs) => set({ trimMaxMs })} format={(x) => `0 to ${x} ms`} />
      <div className="flex flex-wrap gap-5">
        <Switch checked={v.rotateCaptionColor} onChange={(rotateCaptionColor) => set({ rotateCaptionColor })} label="Different highlight color per Page" />
        <Switch checked={v.allowMirror} onChange={(allowMirror) => set({ allowMirror })} label="Allow mirroring" />
      </div>
      {v.allowMirror && <p className="text-xs text-warn">Mirroring only applies to Pages that allow it and flips any text filmed in the video.</p>}
    </div>
  );
}

export function ExportPanel({ spec, patch }: { spec: TemplateSpec; patch: PatchFn }) {
  const x = spec.export;
  const set = (p: Partial<TemplateSpec["export"]>) => patch("export", p);
  return (
    <div className="space-y-4">
      <Slider label="Quality (CRF, lower = better)" min={16} max={28} value={x.crf} onChange={(crf) => set({ crf })} />
      <Field label="Frames per second">
        <Segmented value={String(x.fps) as "24" | "25" | "30" | "60"} onChange={(v) => set({ fps: Number(v) })}
          options={[{ value: "24", label: "24" }, { value: "25", label: "25" }, { value: "30", label: "30" }, { value: "60", label: "60" }]} />
      </Field>
      <Slider label="Bitrate audio" min={96} max={320} step={32} value={x.audioBitrateK} onChange={(audioBitrateK) => set({ audioBitrateK })} format={(v) => `${v}k`} />
      <Switch checked={x.loudnorm} onChange={(loudnorm) => set({ loudnorm })} label="Normalize loudness (-14 LUFS)" />
    </div>
  );
}
