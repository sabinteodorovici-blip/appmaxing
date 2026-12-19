"use client";
import { Plus, Trash2 } from "lucide-react";
import type { HookItem } from "@/lib/template-schema";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";

export function HooksPanel({ hooks, onChange, currentMs, durationMs }: {
  hooks: HookItem[]; onChange: (h: HookItem[]) => void; currentMs: number; durationMs: number;
}) {
  const upd = (i: number, p: Partial<HookItem>) => onChange(hooks.map((h, j) => (j === i ? { ...h, ...p } : h)));
  const sec = (ms: number | null) => (ms == null ? "" : (ms / 1000).toFixed(1));
  const toMs = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s) * 1000)));
  return (
    <div className="space-y-4">
      {hooks.map((h, i) => (
        <div key={h.id} className="rounded-lg border border-border bg-bg-soft p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-subtle">Hook {i + 1}</span>
            <button className="text-subtle hover:text-danger" onClick={() => onChange(hooks.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          <Textarea rows={2} value={h.text} onChange={(e) => upd(i, { text: e.target.value })} placeholder="Textul principal" className="font-medium" />
          <Field label="Variante pentru Pagini" hint="una pe linie" className="mt-3">
            <Textarea rows={3} value={h.variants.join("\n")} placeholder={"POV: you found the perfect gift\nNobody talks about this"}
              onChange={(e) => upd(i, { variants: e.target.value.split("\n") })} />
          </Field>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Field label="Start (s)">
              <div className="flex gap-1">
                <Input type="number" step="0.1" min="0" value={sec(h.startMs)} onChange={(e) => upd(i, { startMs: toMs(e.target.value) ?? 0 })} className="h-9" />
                <Button size="sm" variant="ghost" title="Timpul curent" onClick={() => upd(i, { startMs: Math.round(currentMs) })}>acum</Button>
              </div>
            </Field>
            <Field label="Sfarsit (s)" hint="gol = final">
              <div className="flex gap-1">
                <Input type="number" step="0.1" min="0" value={sec(h.endMs)} onChange={(e) => upd(i, { endMs: toMs(e.target.value) })} className="h-9" />
                <Button size="sm" variant="ghost" title="Timpul curent" onClick={() => upd(i, { endMs: Math.round(currentMs) })}>acum</Button>
              </div>
            </Field>
          </div>
        </div>
      ))}
      <Button variant="secondary" size="sm" onClick={() => onChange([...hooks, {
        id: `h${Date.now().toString(36)}`, text: "", variants: [],
        startMs: Math.round(currentMs), endMs: Math.min(durationMs, Math.round(currentMs) + 2500),
      }])}>
        <Plus className="h-3.5 w-3.5" /> Adauga hook
      </Button>
      <p className="text-xs text-muted">La randarea pe Pagini, fiecare Pagina primeste unul din textele de mai sus (sau din pool-ul ei de hook-uri), ales determinist.</p>
    </div>
  );
}
