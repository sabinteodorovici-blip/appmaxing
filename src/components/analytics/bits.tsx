import Link from "next/link";
import type { ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

/** Bare mici pe zile (ex. postari pe zi in ultimele 7 zile). */
export function MiniBars({ values, goal, className }: { values: number[]; goal?: number; className?: string }) {
  const max = Math.max(1, goal ?? 0, ...values);
  return (
    <div className={cn("flex h-6 items-end gap-[2px]", className)} title={values.join(" · ")}>
      {values.map((v, i) => (
        <span key={i} className={cn("w-1.5 rounded-t-[2px]", v === 0 ? "bg-border" : goal && v >= goal ? "bg-volt" : "bg-volt/50")}
          style={{ height: `${Math.max(8, (v / max) * 100)}%` }} />
      ))}
    </div>
  );
}

/** Progres azi: postate / obiectiv. */
export function GoalBar({ done, goal, className }: { done: number; goal: number; className?: string }) {
  const p = goal > 0 ? Math.min(1, done / goal) : 0;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-border">
        <div className={cn("h-full rounded-full", p >= 1 ? "bg-ok" : "bg-volt")} style={{ width: `${p * 100}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted"><span className="text-fg">{done}</span>/{goal}</span>
    </div>
  );
}

export function Change({ value }: { value: number | null }) {
  if (value == null) return null;
  const up = value >= 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs", up ? "text-ok" : "text-danger")}>
      {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {up ? "+" : ""}{(value * 100).toFixed(1)}%
      <span className="ml-1 text-subtle">vs period before</span>
    </span>
  );
}

/** Rand de KPI-uri lipite, ca intr-un singur card. */
export function KpiRow({ items }: { items: Array<{ label: string; value: ReactNode; hint?: ReactNode; change?: number | null }> }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-5">
      {items.map((k) => (
        <div key={k.label} className="bg-card p-4 md:p-5 [&:last-child:nth-child(odd)]:col-span-2 lg:[&:last-child:nth-child(odd)]:col-span-1">
          <div className="text-[13px] text-muted">{k.label}</div>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
            <span className="font-display text-xl font-bold md:text-2xl tracking-tight tabular-nums">{k.value}</span>
            {k.change !== undefined && <Change value={k.change ?? null} />}
          </div>
          {k.hint && <div className="mt-1 text-xs text-subtle">{k.hint}</div>}
        </div>
      ))}
    </div>
  );
}

/** Taburi ca linkuri (?tab=...). */
export function LinkTabs({ tabs, active }: { tabs: Array<{ id: string; label: string; href: string; count?: number }>; active: string }) {
  return (
    <div className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      {tabs.map((t) => (
        <Link key={t.id} href={t.href} scroll={false}
          className={cn("-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm transition",
            active === t.id ? "border-volt text-fg" : "border-transparent text-muted hover:text-fg")}>
          {t.label}
          {t.count != null && <span className="ml-1.5 rounded-md bg-card-hover px-1.5 py-0.5 text-[11px] text-muted">{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}

/** Filtre de tip "pastila" cu numar (All 50 · Needs attention 3 ...). */
export function FilterPills({ items, active }: { items: Array<{ id: string; label: string; count: number; href: string }>; active: string }) {
  return (
    <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border bg-bg-soft p-0.5">
      {items.map((f) => (
        <Link key={f.id} href={f.href} scroll={false}
          className={cn("rounded-md px-3 py-1.5 text-[13px] transition",
            active === f.id ? "bg-card-hover text-fg ring-1 ring-border-strong" : "text-muted hover:text-fg")}>
          {f.label} <span className="ml-1 tabular-nums text-subtle">{f.count}</span>
        </Link>
      ))}
    </div>
  );
}

export function Avatar({ src, name, className, color }: { src?: string | null; name: string; className?: string; color?: string | null }) {
  if (src) return <img src={src} alt="" className={cn("h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-border", className)} />;
  return (
    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card-hover text-xs font-semibold text-muted ring-1 ring-border", className)}
      style={color ? { background: color, color: "#0e0f14" } : undefined}>
      {name.replace(/^@/, "")[0]?.toUpperCase() ?? "?"}
    </span>
  );
}
