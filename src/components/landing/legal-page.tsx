import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./site-header";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="font-display text-4xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-subtle">Last updated {updated}</p>
        <div className="mt-10 space-y-6 text-[15px] leading-relaxed text-muted [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-fg">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
