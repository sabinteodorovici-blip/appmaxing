import type { ReactNode } from "react";
import { BarChart3, CalendarClock, Layers } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <div className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <Logo />
          <h1 className="mt-8 font-display text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
          {children}
        </div>
      </div>
      <div className="relative hidden flex-1 items-center justify-center overflow-hidden border-l border-border bg-bg-soft/60 lg:flex">
        <div className="absolute inset-0 bg-[radial-gradient(600px_400px_at_70%_20%,rgb(124_92_255/0.18),transparent_60%),radial-gradient(500px_400px_at_20%_90%,rgb(184_255_60/0.10),transparent_60%)]" />
        <div className="relative max-w-md space-y-5 px-10">
          <h2 className="font-display text-3xl font-bold leading-tight tracking-tight">
            One home for every Page you post to<span className="text-volt">.</span>
          </h2>
          {[
            { icon: Layers, t: "Workspaces", d: "Group Pages by client or brand and see who is behind today." },
            { icon: CalendarClock, t: "Smart scheduling", d: "Unique video variants per Page, spaced out so nothing looks like spam." },
            { icon: BarChart3, t: "Analytics", d: "Views, posts per day and followers across every account." },
          ].map(({ icon: Icon, t, d }) => (
            <div key={t} className="flex gap-3 rounded-xl border border-border bg-card/70 p-4">
              <div className="h-fit shrink-0 rounded-lg bg-volt/10 p-2 text-volt"><Icon className="h-4 w-4" /></div>
              <div>
                <div className="text-sm font-semibold">{t}</div>
                <div className="text-sm text-muted">{d}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
