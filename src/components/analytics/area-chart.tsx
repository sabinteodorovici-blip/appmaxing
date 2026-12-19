"use client";
import { useMemo, useRef, useState } from "react";
import { compact } from "@/lib/utils";

export type ChartPoint = { label: string; value: number; extra?: string };

/** Grafic arie simplu (o serie), cu linie de 2px, grila discreta si tooltip la hover. */
export function AreaChart({ data, height = 220, color = "#b8ff3c", unit = "views" }: { data: ChartPoint[]; height?: number; color?: string; unit?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 1000;
  const H = height;
  const pad = { l: 44, r: 12, t: 12, b: 26 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = useMemo(() => {
    const p = Math.pow(10, Math.floor(Math.log10(max)));
    const steps = [1, 2, 2.5, 5, 10];
    const step = steps.map((s) => s * p).find((s) => max / s <= 4) ?? p * 10;
    return { top: Math.ceil(max / step) * step, step };
  }, [max]);
  const x = (i: number) => pad.l + (data.length <= 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (data.length - 1));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice.top);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ");
  const area = data.length ? `${line} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z` : "";
  const ticks = [];
  for (let v = 0; v <= nice.top + 1e-9; v += nice.step) ticks.push(v);
  const every = Math.max(1, Math.ceil(data.length / 8));

  const onMove = (e: React.MouseEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !data.length) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 1; i < data.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setHover(best);
  };

  return (
    <div ref={ref} className="relative" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img" aria-label={`${unit} per day`}>
        <defs>
          <linearGradient id="am-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <line key={t} x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--color-border)" strokeDasharray={t === 0 ? undefined : "3 5"} vectorEffect="non-scaling-stroke" />
        ))}
        {area && <path d={area} fill="url(#am-area)" />}
        {line && <path d={line} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={y(0)} stroke="var(--color-border-strong)" vectorEffect="non-scaling-stroke" />}
      </svg>
      {/* Etichetele axelor in HTML, ca sa nu se deformeze */}
      {ticks.map((t) => (
        <span key={t} className="pointer-events-none absolute left-0 w-10 -translate-y-1/2 text-right text-[11px] tabular-nums text-subtle" style={{ top: `${(y(t) / H) * 100}%` }}>
          {compact(t)}
        </span>
      ))}
      {data.map((d, i) =>
        i % every === 0 || i === data.length - 1 ? (
          <span key={i} className="pointer-events-none absolute bottom-0 -translate-x-1/2 whitespace-nowrap text-[11px] text-subtle" style={{ left: `${(x(i) / W) * 100}%` }}>
            {d.label}
          </span>
        ) : null,
      )}
      {hover != null && data[hover] && (
        <>
          <span className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(data[hover].value) / H) * 100}%`, background: color }} />
          <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-xl"
            style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}>
            <div className="text-subtle">{data[hover].label}</div>
            <div className="mt-0.5 font-semibold tabular-nums text-fg">{data[hover].value.toLocaleString("en-US")} {unit}</div>
            {data[hover].extra && <div className="text-muted">{data[hover].extra}</div>}
          </div>
        </>
      )}
    </div>
  );
}
