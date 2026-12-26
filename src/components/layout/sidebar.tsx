"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bot, CalendarDays, ChevronsUpDown, Clapperboard, Film, LayoutDashboard, LayoutTemplate, Link2, ListChecks, LogOut,
  PenSquare, Rocket, Settings, Shield, Sparkles, Users, Layers, Menu, X,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

type Item = { href: string; label: string; icon: typeof Film; admin?: boolean };
const GROUPS: Array<{ title: string; items: Item[] }> = [
  {
    title: "General",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/workspaces", label: "Workspaces", icon: Layers },
      { href: "/pages", label: "Pages", icon: Users },
      { href: "/library", label: "Content", icon: Film },
    ],
  },
  {
    title: "Create",
    items: [
      { href: "/editor", label: "Editor", icon: Clapperboard },
      { href: "/templates", label: "Templates", icon: LayoutTemplate },
      { href: "/renders", label: "Renders", icon: Rocket },
    ],
  },
  {
    title: "Publish",
    items: [
      { href: "/composer", label: "Composer", icon: PenSquare },
      { href: "/calendar", label: "Calendar", icon: CalendarDays },
      { href: "/posts", label: "Posts", icon: ListChecks },
      { href: "/ai-influencer", label: "AI Influencer", icon: Sparkles, admin: true },
    ],
  },
  {
    title: "Settings",
    items: [
      { href: "/connections", label: "Connections", icon: Link2 },
      { href: "/mcp", label: "Claude (MCP)", icon: Bot, admin: true },
      { href: "/admin", label: "Admin", icon: Shield, admin: true },
    ],
  },
];

export type SidebarUser = { name: string; email: string; role: string };

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
}

function UserMenu({ user, onNavigate }: { user: SidebarUser; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div ref={ref} className="relative mt-auto">
      {open && (
        <div className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
          <div className="border-b border-border px-3 py-2.5 text-xs text-muted">{user.email}</div>
          <Link href="/account" onClick={() => { setOpen(false); onNavigate?.(); }} className="flex items-center gap-2 px-3 py-2 text-sm text-muted hover:bg-card-hover hover:text-fg">
            <Settings className="h-4 w-4" /> Account settings
          </Link>
          <button
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              window.location.assign("/login");
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-muted hover:bg-card-hover hover:text-fg"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-card">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet/20 text-xs font-semibold text-[#b9a8ff] ring-1 ring-violet/30">
          {initials(user.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{user.name}</span>
          <span className="block text-xs text-subtle">{user.role === "admin" ? "Admin" : "Member"}</span>
        </span>
        <ChevronsUpDown className="h-4 w-4 text-subtle" />
      </button>
    </div>
  );
}

function NavLinks({ user, onNavigate }: { user: SidebarUser; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav className="mt-6 flex flex-1 flex-col gap-5 overflow-y-auto">
      {GROUPS.map((g) => {
        const items = g.items.filter((i) => !i.admin || user.role === "admin");
        if (!items.length) return null;
        return (
          <div key={g.title}>
            <div className="mb-1 px-3 text-[11px] font-medium text-subtle">{g.title}</div>
            <div className="flex flex-col gap-0.5">
              {items.map(({ href, label, icon: Icon }) => {
                const active = href === "/" ? path === "/" : path.startsWith(href);
                return (
                  <Link key={href} href={href} onClick={onNavigate}
                    className={cn("group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition md:py-1.5",
                      active ? "bg-card text-fg ring-1 ring-border" : "text-muted hover:bg-card/60 hover:text-fg")}>
                    <Icon className={cn("h-4 w-4", active ? "text-volt" : "text-subtle group-hover:text-muted")} />
                    {label}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

export function Sidebar({ user }: { user: SidebarUser }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-bg/70 px-3 py-5 backdrop-blur md:flex">
      <Link href="/" className="px-2">
        <Logo />
      </Link>
      <NavLinks user={user} />
      <UserMenu user={user} />
    </aside>
  );
}

/** Pe telefon: buton de meniu in header care deschide navigarea intr-un sertar din stanga. */
export function MobileNav({ user }: { user: SidebarUser }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [open]);
  return (
    <div className="flex min-w-0 items-center gap-2 md:hidden">
      <button
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        className="-ml-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-card hover:text-fg"
      >
        <Menu className="h-5 w-5" />
      </button>
      <Link href="/" className="min-w-0" aria-label="AppMaxing">
        <Logo className="max-[379px]:hidden" />
        <LogoMark className="min-[380px]:hidden" />
      </Link>
      {/* Portal in body: header-ul are backdrop-blur, care ar inchide un "fixed" in interiorul lui. */}
      {open && createPortal(
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[min(18rem,85vw)] flex-col border-r border-border bg-bg px-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] shadow-2xl">
            <div className="flex items-center justify-between px-2">
              <Link href="/" onClick={() => setOpen(false)}>
                <Logo />
              </Link>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-card hover:text-fg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <NavLinks user={user} onNavigate={() => setOpen(false)} />
            <UserMenu user={user} onNavigate={() => setOpen(false)} />
          </aside>
        </div>,
        document.body,
      )}
    </div>
  );
}
