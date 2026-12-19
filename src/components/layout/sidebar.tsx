"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, CalendarDays, Clapperboard, Film, Home, LayoutTemplate, Link2, ListChecks, Package, PenSquare, Rocket, Users } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Acasa", icon: Home },
  { href: "/library", label: "Biblioteca", icon: Film },
  { href: "/products", label: "Produse", icon: Package },
  { href: "/editor", label: "Editor", icon: Clapperboard },
  { href: "/templates", label: "Template-uri", icon: LayoutTemplate },
  { href: "/pages", label: "Pagini", icon: Users },
  { href: "/renders", label: "Randari", icon: Rocket },
  { href: "/composer", label: "Composer", icon: PenSquare },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/posts", label: "Postari", icon: ListChecks },
  { href: "/connections", label: "Conectari Meta", icon: Link2 },
  { href: "/mcp", label: "Server MCP", icon: Bot },
];

const SOON: string[] = [];

export function Sidebar({ cloud = false }: { cloud?: boolean }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-bg/70 px-3 py-5 backdrop-blur md:flex">
      <Link href="/" className="px-2">
        <Logo />
      </Link>
      <nav className="mt-8 flex flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link key={href} href={href}
              className={cn("group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                active ? "bg-card text-fg ring-1 ring-border" : "text-muted hover:bg-card/60 hover:text-fg")}>
              <Icon className={cn("h-4 w-4", active ? "text-volt" : "text-subtle group-hover:text-muted")} />
              {label}
            </Link>
          );
        })}
      </nav>
      {SOON.length > 0 && <div className="mt-8 px-3 text-[11px] font-semibold uppercase tracking-wider text-subtle">In curand</div>}
      <div className="mt-2 flex flex-col gap-0.5">
        {SOON.map((s) => (
          <div key={s} className="flex items-center justify-between rounded-lg px-3 py-1.5 text-[13px] text-subtle">
            {s}
          </div>
        ))}
      </div>
      <div className="mt-auto rounded-xl border border-border bg-card/60 p-3 text-xs text-muted">
        {cloud ? (
          <>
            <div className="font-semibold text-fg">Cloud · Supabase</div>
            Baza si fisierele sunt in cloud. Randarile ruleaza pe worker (Mac-ul tau).
          </>
        ) : (
          <>
            <div className="font-semibold text-fg">Local</div>
            Ruleaza pe Mac-ul tau. Fisierele stau in <span className="font-mono text-fg/80">storage/</span>.
          </>
        )}
      </div>
    </aside>
  );
}
