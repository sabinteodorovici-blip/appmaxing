import { CalendarDays, Clapperboard, LayoutDashboard, Library, Layers, Package, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { LogoMark } from "@/components/brand/logo";

/** Captura "falsa" a aplicatiei, desenata in HTML (se vede clar pe orice ecran si nu trebuie actualizata la fiecare redesign). */
const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Chip = { t: string; c: "volt" | "violet" | "sky" | "pink"; time: string };
const week: Chip[][] = [
  [{ t: "Desk lamp hook A", c: "volt", time: "09:10" }, { t: "Desk lamp hook B", c: "violet", time: "13:40" }],
  [{ t: "Posture strap", c: "sky", time: "10:25" }, { t: "Posture strap v2", c: "volt", time: "18:05" }, { t: "Mini blender", c: "pink", time: "21:30" }],
  [{ t: "Mini blender", c: "violet", time: "11:15" }],
  [{ t: "Car vacuum", c: "volt", time: "08:50" }, { t: "Car vacuum v3", c: "sky", time: "16:20" }],
  [{ t: "Desk lamp hook C", c: "pink", time: "12:00" }, { t: "LED strip", c: "volt", time: "19:45" }],
  [{ t: "LED strip v2", c: "violet", time: "10:30" }],
  [{ t: "Posture strap v4", c: "sky", time: "17:10" }, { t: "Mini blender v2", c: "volt", time: "20:15" }],
];

const chipColor = {
  volt: "border-volt/30 bg-volt/10 text-volt",
  violet: "border-violet/40 bg-violet/15 text-[#b9a8ff]",
  sky: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  pink: "border-pink-400/30 bg-pink-400/10 text-pink-300",
};

const nav = [
  { i: LayoutDashboard, t: "Dashboard" },
  { i: Library, t: "Library" },
  { i: Clapperboard, t: "Editor" },
  { i: CalendarDays, t: "Calendar", active: true },
  { i: Layers, t: "Workspaces" },
  { i: Package, t: "Products" },
];

export function ProductMockup({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border-strong bg-bg shadow-[0_40px_120px_-30px_rgb(124_92_255/0.45)]", className)} aria-hidden>
      <div className="flex items-center gap-1.5 border-b border-border bg-bg-soft px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-4 rounded-md bg-card px-3 py-0.5 text-[10px] text-subtle">appmaxing.vercel.app/calendar</span>
      </div>
      <div className="flex">
        {!compact && (
          <div className="hidden w-40 shrink-0 border-r border-border bg-bg-soft/60 p-3 sm:block">
            <div className="mb-4 flex items-center gap-2">
              <LogoMark className="h-6 w-6" />
              <span className="font-display text-xs font-bold">App<span className="text-volt">Maxing</span></span>
            </div>
            {nav.map(({ i: Icon, t, active }) => (
              <div key={t} className={cn("mb-0.5 flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px]", active ? "bg-volt/10 text-volt" : "text-muted")}>
                <Icon className="h-3.5 w-3.5" />
                {t}
              </div>
            ))}
            <div className="mt-6 rounded-lg border border-violet/30 bg-violet/10 p-2 text-[10px] leading-snug text-[#c9bcff]">
              <Sparkles className="mb-1 h-3 w-3" />
              Claude scheduled 14 posts for next week
            </div>
          </div>
        )}
        <div className="min-w-0 flex-1 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <div className="font-display text-sm font-bold">Content calendar</div>
              <div className="text-[10px] text-subtle">12 Pages · posts spread 40+ min apart</div>
            </div>
            <div className="flex gap-1.5">
              <span className="rounded-md border border-border px-2 py-1 text-[10px] text-muted">Week</span>
              <span className="rounded-md bg-volt px-2 py-1 text-[10px] font-semibold text-bg">+ Schedule</span>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {days.map((d, i) => (
              <div key={d} className="min-w-0">
                <div className="mb-1.5 text-center text-[9px] font-semibold uppercase tracking-wider text-subtle">{d}</div>
                <div className={cn("space-y-1 rounded-lg border border-border bg-card/60 p-1", compact ? "h-36" : "h-44")}>
                  {week[i].map((c) => (
                    <div key={c.t + c.time} className={cn("truncate rounded border px-1 py-0.5 text-[8.5px] leading-tight", chipColor[c.c])}>
                      <div className="opacity-70">{c.time}</div>
                      <div className="truncate font-medium">{c.t}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { k: "Views (7d)", v: "184.2K", d: "+32%" },
              { k: "Posts today", v: "36", d: "on schedule" },
              { k: "Followers", v: "48.9K", d: "+1.2K" },
            ].map((s) => (
              <div key={s.k} className="rounded-lg border border-border bg-card/60 px-2.5 py-2">
                <div className="text-[9px] text-subtle">{s.k}</div>
                <div className="font-display text-sm font-bold">{s.v}</div>
                <div className="text-[9px] text-volt">{s.d}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
