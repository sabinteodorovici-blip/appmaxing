"use client";
import { useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { api } from "@/components/ui/api";
import { useToast } from "@/components/ui/toast";
import type { HookItem } from "@/lib/template-schema";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";

export function HooksPanel({ hooks, onChange, currentMs, durationMs }: {
  hooks: HookItem[]; onChange: (h: HookItem[]) => void; currentMs: number; durationMs: number;
}) {
  const upd = (i: number, p: Partial<HookItem>) => onChange(hooks.map((h, j) => (j === i ? { ...h, ...p } : h)));
  const sec = (ms: number | null) => (ms == null ? "" : (ms / 1000).toFixed(1));
  const toMs = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s) * 1000)));
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  // "Let AI Suggest": adauga variante noi in acelasi stil cu hook-ul si variantele existente.
  const aiSuggest = async (i: number) => {
    const h = hooks[i];
    setBusy(i);
    try {
      const r = await api<{ suggestions: string[] }>("/api/ai/suggest", {
        method: "POST", json: { kind: "hook", examples: [h.text, ...h.variants].filter((t) => t.trim()), count: 6 },
      });
      upd(i, { variants: [...h.variants.filter((v) => v.trim()), ...r.suggestions] });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="space-y-4">
      {hooks.map((h, i) => (
        <div key={h.id} className="rounded-lg border border-border bg-bg-soft p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">Hook {i + 1}</span>
            <button className="text-subtle hover:text-danger" onClick={() => onChange(hooks.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          <Textarea rows={2} value={h.text} onChange={(e) => upd(i, { text: e.target.value })} placeholder="The main text" className="font-medium" />
          <div className="mt-3 flex justify-end">
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => aiSuggest(i)}>
              <Sparkles className="h-3.5 w-3.5" /> {busy === i ? "Thinking..." : "Let AI Suggest"}
            </Button>
          </div>
          <Field label="Variants for Pages" hint="one per line" className="mt-1">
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
      <Button variant="secondary" size="sm" onClick={() => onChange([...hooks, {
        id: `h${Date.now().toString(36)}`, text: "", variants: [],
        startMs: Math.round(currentMs), endMs: Math.min(durationMs, Math.round(currentMs) + 2500),
      }])}>
        <Plus className="h-3.5 w-3.5" /> Add hook
      </Button>
      <p className="text-xs text-muted">When rendering for Pages, each Page gets one of the texts above (or from its own hook pool), picked deterministically.</p>
    </div>
  );
}
