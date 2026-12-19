import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ProductMockup } from "@/components/landing/product-mockup";

/** Ecranele de login / inregistrare: stanga prezentare + captura aplicatiei, dreapta formularul. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <div className="relative hidden w-1/2 overflow-hidden border-r border-border bg-bg-soft/60 lg:block">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgb(38_42_53/0.5)_1px,transparent_1px),linear-gradient(to_bottom,rgb(38_42_53/0.5)_1px,transparent_1px)] bg-[size:48px_48px]" />
        <div className="absolute inset-0 bg-[radial-gradient(600px_400px_at_80%_10%,rgb(124_92_255/0.18),transparent_60%),radial-gradient(500px_400px_at_10%_95%,rgb(184_255_60/0.10),transparent_60%)]" />
        <div className="relative flex h-full flex-col px-12 py-10 xl:px-16">
          <Link href="/welcome" aria-label="AppMaxing home"><Logo /></Link>
          <div className="my-auto max-w-xl py-10">
            <h2 className="font-display text-4xl font-bold leading-[1.08] tracking-tight xl:text-5xl">
              A full week of posts<span className="text-volt">,</span> scheduled before dinner<span className="text-volt">.</span>
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">
              Connect your Pages, drop in your product videos and let AppMaxing spread unique versions across every account.
            </p>
            <ProductMockup compact className="mt-10 origin-top-left -rotate-1" />
          </div>
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-10">
        <div className="w-full max-w-md">
          <Link href="/welcome" className="mb-10 block lg:hidden" aria-label="AppMaxing home"><Logo /></Link>
          <h1 className="text-center font-display text-3xl font-bold tracking-tight">{title}</h1>
          <p className="mt-2 text-center text-muted">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
