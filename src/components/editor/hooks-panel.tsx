"use client";
import { Plus, Trash2 } from "lucide-react";
import type { HookItem } from "@/lib/template-schema";
import { Field, Input, Segmented, Select, Slider, Switch, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";

const POSITIONS = [
  { key: "top", label: "Top", y: 0.17 },
  { key: "middle", label: "Middle", y: 0.5 },
  { key: "bottom", label: "Bottom (CTA)", y: 0.77 },
];

export function HooksPanel({ hooks, onChange, currentMs, durationMs }: {
  hooks: HookItem[]; onChange: (h: HookItem[]) => void; currentMs: number; durationMs: number;
}) {
  const upd = (i: number, p: Partial<HookItem>) => onChange(hooks.map((h, j) => (j === i ? { ...h, ...p } : h)));
  const sec = (ms: number | null) => (ms == null ? "" : (ms / 1000).toFixed(1));
  const toMs = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s) * 1000)));
  const posValue = (y: number | null | undefined) => (y == null ? "style" : POSITIONS.find((p) => p.y === y)?.key ?? "custom");
  return (
    <div className="space-y-4">
      {hooks.map((h, i) => (
        <div key={h.id} className="rounded-lg border border-border bg-bg-soft p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">Hook {i + 1}</span>
            <button className="text-subtle hover:text-danger" onClick={() => onChange(hooks.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          <Textarea rows={2} value={h.text} onChange={(e) => upd(i, { text: e.target.value })} placeholder="The main text" className="font-medium" />
          <p className="mt-1 text-[11px] text-subtle">Tip: <code>||</code> splits it into separate texts, e.g. <code>Babe, stop buying weird stuff 🙄 || Me: 😂</code> puts &quot;Me: 😂&quot; lower, on the left.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Field label="Position">
              <Select value={posValue(h.y)} className="h-9"
                onChange={(e) => upd(i, { y: e.target.value === "style" ? null : POSITIONS.find((p) => p.key === e.target.value)?.y ?? h.y })}>
                <option value="style">Template (top)</option>
                {POSITIONS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                {posValue(h.y) === "custom" && <option value="custom">Custom ({Math.round((h.y ?? 0) * 100)}%)</option>}
              </Select>
            </Field>
            <Field label="Align">
              <Segmented value={h.align ?? "center"} onChange={(align) => upd(i, { align })}
                options={[{ value: "center", label: "Center" }, { value: "left", label: "Left" }]} />
            </Field>
          </div>
          <div className="mt-3 space-y-2">
            <Switch checked={h.chance != null && h.chance < 1} label="Random: only on some videos"
              onChange={(on) => upd(i, { chance: on ? 0.5 : undefined })} />
            {h.chance != null && h.chance < 1 && (
              <Slider value={Math.round(h.chance * 100)} min={10} max={90} step={10} label="Shown on" format={(v) => `${v}% of videos`}
                onChange={(v) => upd(i, { chance: v / 100 })} />
            )}
          </div>
          <Field label="Variants for Pages" hint="one per line" className="mt-3">
            <Textarea rows={3} value={h.variants.join("\n")} placeholder={"POV: you found the perfect gift\nNobody talks about this"}
              onChange={(e) => upd(i, { variants: e.target.value.split("\n") })} />
          </Field>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Field label="Start (s)">
              <div className="flex gap-1">
                <Input type="number" step="0.1" min="0" value={sec(h.startMs)} onChange={(e) => upd(i, { startMs: toMs(e.target.value) ?? 0 })} className="h-9" />
                <Button size="sm" variant="ghost" title="Current time" onClick={() => upd(i, { startMs: Math.round(currentMs) })}>now</Button>
              </div>
            </Field>
            <Field label="End (s)" hint="empty = until the end">
              <div className="flex gap-1">
                <Input type="number" step="0.1" min="0" value={sec(h.endMs)} onChange={(e) => upd(i, { endMs: toMs(e.target.value) })} className="h-9" />
                <Button size="sm" variant="ghost" title="Current time" onClick={() => upd(i, { endMs: Math.round(currentMs) })}>now</Button>
              </div>
            </Field>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => onChange([...hooks, {
          id: `h${Date.now().toString(36)}`, text: "", variants: [],
          startMs: Math.round(currentMs), endMs: Math.min(durationMs, Math.round(currentMs) + 2500),
        }])}>
          <Plus className="h-3.5 w-3.5" /> Add hook
        </Button>
        <Button variant="ghost" size="sm" title="Second text at the bottom, from second 3 to the end" onClick={() => onChange([...hooks, {
          id: `h${Date.now().toString(36)}`, text: "Get yours here 👇🏻", variants: ["Get yours down below 👇🏻"],
          startMs: 3000, endMs: null, y: 0.77, align: "center",
        }])}>
          <Plus className="h-3.5 w-3.5" /> Bottom CTA
        </Button>
      </div>
      <p className="text-xs text-muted">When rendering for Pages, each Page gets one of the texts above (or from its own hook pool), picked deterministically.</p>
    </div>
  );
}
