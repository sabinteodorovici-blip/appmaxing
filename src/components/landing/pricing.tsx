"use client";
import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

/** Preturile sunt orientative: platile nu sunt conectate inca, toate butoanele duc la inregistrare. */
const plans = [
  {
    id: "starter",
    name: "Starter",
    blurb: "Try the workflow on a few Pages.",
    monthly: 0,
    yearly: 0,
    cta: "Start for free",
    features: ["Up to 3 Pages", "30 scheduled posts / month", "Auto captions and text hooks", "Logo and 9:16 crop", "Content calendar"],
  },
  {
    id: "pro",
    name: "Pro",
    blurb: "For sellers running a network of Pages.",
    monthly: 29,
    yearly: 23,
    cta: "Get started",
    popular: true,
    features: ["Up to 25 Pages", "Unlimited scheduled posts", "Unique video variants per Page", "Anti-spam spacing and quiet hours", "Analytics for every Page", "Claude assistant (MCP)"],
  },
  {
    id: "agency",
    name: "Agency",
    blurb: "For teams posting for many brands.",
    monthly: 79,
    yearly: 63,
    cta: "Get started",
    features: ["Unlimited Pages", "Everything in Pro", "Client workspaces", "Shopify sales per Page", "Bulk uploads and templates", "Priority support"],
  },
];

export function Pricing() {
  const [yearly, setYearly] = useState(true);
  return (
    <div>
      <div className="mx-auto mb-10 flex w-fit items-center gap-1 rounded-full border border-border bg-card p-1 text-sm">
        {[false, true].map((y) => (
          <button
            key={String(y)}
            onClick={() => setYearly(y)}
            className={cn("rounded-full px-4 py-1.5 transition-colors", yearly === y ? "bg-fg text-bg font-semibold" : "text-muted hover:text-fg")}
          >
            {y ? "Yearly" : "Monthly"}
            {y && <span className={cn("ml-1.5 text-xs", yearly ? "text-violet" : "text-volt")}>-20%</span>}
          </button>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        {plans.map((p) => {
          const price = yearly ? p.yearly : p.monthly;
          return (
            <div
              key={p.id}
              className={cn(
                "relative flex flex-col rounded-2xl border p-7",
                p.popular ? "border-volt/50 bg-gradient-to-b from-volt/[0.07] to-card shadow-[0_30px_80px_-40px_rgb(184_255_60/0.5)]" : "border-border bg-card",
              )}
            >
              {p.popular && <span className="absolute -top-3 left-7 rounded-full bg-volt px-3 py-1 text-xs font-semibold text-bg">Most popular</span>}
              <div className="font-display text-lg font-bold">{p.name}</div>
              <div className="mt-1 text-sm text-muted">{p.blurb}</div>
              <div className="mt-6 flex items-end gap-1.5">
                <span className="font-display text-5xl font-bold tracking-tight">${price}</span>
                <span className="mb-1.5 text-sm text-muted">{price === 0 ? "forever" : "/ month"}</span>
              </div>
              <div className="mt-1 h-5 text-xs text-subtle">{price > 0 && yearly ? `billed $${price * 12} yearly` : price > 0 ? "billed monthly" : ""}</div>
              <Link href={`/signup?plan=${p.id}`} className={buttonClass({ variant: p.popular ? "primary" : "secondary", size: "lg" }, "mt-6 w-full justify-center")}>
                {p.cta}
              </Link>
              <ul className="mt-7 space-y-3 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className={cn("mt-0.5 h-4 w-4 shrink-0", p.popular ? "text-volt" : "text-muted")} />
                    <span className="text-fg/90">{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
