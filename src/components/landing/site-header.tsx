import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";

const links = [
  { href: "/welcome#how", t: "How it works" },
  { href: "/welcome#features", t: "Features" },
  { href: "/welcome#assistant", t: "AI assistant" },
  { href: "/welcome#pricing", t: "Pricing" },
  { href: "/welcome#faq", t: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-bg/75 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-5">
        <Link href="/welcome" aria-label="AppMaxing home"><Logo /></Link>
        <nav className="hidden items-center gap-7 text-sm text-muted md:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="transition-colors hover:text-fg">{l.t}</a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className={buttonClass({ variant: "ghost" })}>Log in</Link>
          <Link href="/signup" className={buttonClass({ variant: "primary" })}>Get started</Link>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-sm text-subtle sm:flex-row">
        <div className="flex items-center gap-3">
          <Logo className="scale-90" />
          <span>© {new Date().getFullYear()}</span>
        </div>
        <div className="flex gap-6">
          <Link href="/privacy" className="hover:text-fg">Privacy</Link>
          <Link href="/terms" className="hover:text-fg">Terms</Link>
          <Link href="/login" className="hover:text-fg">Log in</Link>
        </div>
      </div>
    </footer>
  );
}
