"use client";
import { cn } from "@/lib/utils";
import type { ComponentProps, ReactNode } from "react";

const field =
  "w-full rounded-lg border border-border bg-bg-soft px-3 text-sm text-fg placeholder:text-subtle focus:border-volt/60 focus:outline-none focus:ring-2 focus:ring-volt/15 transition";

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={cn(field, "h-10", className)} {...p} />;
}

export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea className={cn(field, "py-2 leading-relaxed", className)} {...p} />;
}

export function Select({ className, children, ...p }: ComponentProps<"select">) {
  return (
    <select className={cn(field, "h-10 appearance-none bg-[length:12px] bg-[right_12px_center] bg-no-repeat pr-8", className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2 4l4 4 4-4' fill='none' stroke='%239aa1b2' stroke-width='1.5'/%3E%3C/svg%3E\")" }}
      {...p}>
      {children}
    </select>
  );
}

export function Label({ children, hint, className }: { children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-1.5 flex items-baseline justify-between gap-2", className)}>
      <span className="text-[13px] font-medium text-fg/90">{children}</span>
      {hint != null && <span className="text-xs tabular-nums text-subtle">{hint}</span>}
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <Label hint={hint}>{label}</Label>
      {children}
    </label>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="flex items-center gap-2.5 text-sm text-fg/90">
      <span className={cn("relative h-5 w-9 rounded-full border transition", checked ? "border-volt bg-volt" : "border-border-strong bg-bg-soft")}>
        <span className={cn("absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all", checked ? "left-[18px] bg-[#0E0F14]" : "left-0.5 bg-muted")} />
      </span>
      {label}
    </button>
  );
}

export function Slider({ value, onChange, min, max, step = 1, label, format }: {
  value: number; onChange: (v: number) => void; min: number; max: number; step?: number; label: ReactNode; format?: (v: number) => string;
}) {
  return (
    <label className="block">
      <Label hint={format ? format(value) : value}>{label}</Label>
      <input type="range" className="w-full" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function ColorInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: ReactNode }) {
  return (
    <label className="block">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-10 cursor-pointer" />
        <Input value={value} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && onChange(e.target.value.toUpperCase())}
          className="h-9 font-mono text-xs" />
      </div>
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: Array<{ value: T; label: ReactNode }>; onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-bg-soft p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cn("rounded-md px-3 py-1.5 text-[13px] transition", value === o.value ? "bg-card-hover text-fg shadow-sm ring-1 ring-border-strong" : "text-muted hover:text-fg")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
