import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  Clapperboard,
  Copy,
  Layers,
  Library,
  Plug,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { FacebookIcon, InstagramIcon, TikTokIcon, YouTubeIcon } from "@/components/brand/social-icons";
import { ProductMockup } from "@/components/landing/product-mockup";
import { Pricing } from "@/components/landing/pricing";
import { SiteFooter, SiteHeader } from "@/components/landing/site-header";

export const metadata = {
  title: { absolute: "AppMaxing · Post product videos to every Page, on autopilot" },
  description: "Upload a product video once. AppMaxing adds hooks and captions, makes a unique version for every Facebook Page and Instagram account, and spreads the posts out so nothing looks like spam.",
};

const steps = [
  { icon: Plug, t: "Connect your Pages", d: "Sign in with Facebook once and pick the Pages and Instagram accounts you want to post to. Group them by client or brand." },
  { icon: Upload, t: "Drop in your videos", d: "Upload product videos (or let Claude send them). Captions, text hooks, your logo and the 9:16 crop are added for you." },
  { icon: CalendarClock, t: "Schedule and relax", d: "Pick the days. Each Page gets its own version at its own time, spaced out to stay clear of spam filters." },
];

const features = [
  { icon: Library, t: "Video library by product", d: "Every clip lives under the product it sells, with tags, status and where it already ran." },
  { icon: Clapperboard, t: "Editor built for short video", d: "Word-by-word captions, scroll-stopping hooks, watermark and safe-zone crop, saved as reusable templates." },
  { icon: Copy, t: "Unique variant per Page", d: "Small changes in trim, speed, color and hook so twenty Pages never post the exact same file." },
  { icon: CalendarClock, t: "Anti-spam scheduler", d: "Minimum gaps, daily caps and quiet hours per Page. Posts drip out naturally instead of all at once." },
  { icon: Layers, t: "Workspaces for clients", d: "Keep every brand separate, with its own Pages, calendar and numbers." },
  { icon: BarChart3, t: "Analytics that matter", d: "Views, followers and posts per day for each Page, plus Shopify sales next to the content that drove them." },
];

const faqs = [
  { q: "Which platforms can I post to?", a: "Facebook Pages (including Reels) and Instagram business accounts today. TikTok and YouTube Shorts are next on the roadmap." },
  { q: "Do I need to install anything?", a: "No. AppMaxing runs in the browser. Sign up with Google, Facebook or email and connect your Pages in a couple of clicks." },
  { q: "Will my Pages get flagged for posting the same video?", a: "Every Page gets its own variant of the video and its own posting time, with gaps and daily limits you control. That is the whole point of AppMaxing." },
  { q: "How does the Claude assistant work?", a: "AppMaxing exposes an MCP server. Connect it to Claude and ask it to upload new videos, write hooks and captions and fill your calendar, in plain English." },
  { q: "Can I cancel anytime?", a: "Yes. No contracts. You can stay on the free plan as long as you like and upgrade only when you need more Pages." },
  { q: "Is my Facebook access safe?", a: "Tokens are encrypted at rest and only used to publish what you schedule. You can disconnect any account from the Connections page at any moment." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-hidden">
      <SiteHeader />

      {/* Hero */}
      <section className="relative">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(38_42_53/0.45)_1px,transparent_1px),linear-gradient(to_bottom,rgb(38_42_53/0.45)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
        <div className="relative mx-auto max-w-6xl px-5 pb-20 pt-20 text-center sm:pt-28">
          <div className="mx-auto mb-7 flex w-fit items-center gap-2 rounded-full border border-border bg-card/80 px-3 py-1.5 text-xs text-muted">
            <span className="flex -space-x-1">
              <FacebookIcon className="h-4 w-4" />
              <InstagramIcon className="h-4 w-4" />
            </span>
            Facebook + Instagram today · TikTok and YouTube soon
          </div>
          <h1 className="mx-auto max-w-4xl font-display text-5xl font-bold leading-[1.02] tracking-tight sm:text-7xl">
            Post to every Page.
            <br />
            <span className="bg-gradient-to-r from-volt via-[#d8ff8a] to-violet bg-clip-text text-transparent">Never look like spam.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-muted">
            Upload a product video once. AppMaxing adds the hook and captions, makes a unique version for each of your Pages and spreads the posts across the week.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link href="/signup" className={buttonClass({ variant: "primary", size: "lg" }, "h-12 px-6")}>
              Get started free <ArrowRight className="h-4 w-4" />
            </Link>
            <a href="#pricing" className={buttonClass({ variant: "secondary", size: "lg" }, "h-12 px-6")}>See pricing</a>
          </div>
          <p className="mt-4 text-xs text-subtle">Free plan, no card required. Sign up with Google or Facebook.</p>

          <div className="relative mx-auto mt-16 max-w-5xl">
            <div className="absolute -inset-x-10 -top-10 bottom-0 bg-[radial-gradient(closest-side,rgb(124_92_255/0.25),transparent)] blur-2xl" />
            <ProductMockup className="relative text-left" />
          </div>
        </div>
      </section>

      {/* Platforms */}
      <section className="border-y border-border bg-bg-soft/50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-12 gap-y-4 px-5 py-7 text-sm text-muted">
          <span className="text-xs uppercase tracking-[0.18em] text-subtle">Publish to</span>
          <span className="flex items-center gap-2"><FacebookIcon className="h-5 w-5" /> Facebook Pages</span>
          <span className="flex items-center gap-2"><InstagramIcon className="h-5 w-5" /> Instagram</span>
          <span className="flex items-center gap-2 opacity-60"><TikTokIcon className="h-5 w-5" /> TikTok <em className="not-italic text-xs text-subtle">soon</em></span>
          <span className="flex items-center gap-2 opacity-60"><YouTubeIcon className="h-5 w-5" /> YouTube Shorts <em className="not-italic text-xs text-subtle">soon</em></span>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <SectionTitle kicker="How it works" title="From raw clip to a full week of posts" sub="Three steps. Most people schedule their first week the same afternoon they sign up." />
          <div className="mt-14 grid gap-5 md:grid-cols-3">
            {steps.map(({ icon: Icon, t, d }, i) => (
              <div key={t} className="relative rounded-2xl border border-border bg-card p-7">
                <div className="mb-6 flex items-center justify-between">
                  <div className="rounded-xl bg-volt/10 p-2.5 text-volt"><Icon className="h-5 w-5" /></div>
                  <span className="font-display text-4xl font-bold text-border-strong">0{i + 1}</span>
                </div>
                <div className="font-display text-lg font-bold">{t}</div>
                <p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-20 border-t border-border bg-bg-soft/40">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <SectionTitle kicker="Features" title="Everything an ecom video machine needs" sub="Built for people who sell products with short videos across many Pages." />
          <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, t, d }) => (
              <div key={t} className="bg-bg p-7 transition-colors hover:bg-card">
                <Icon className="h-5 w-5 text-volt" />
                <div className="mt-5 font-semibold">{t}</div>
                <p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AI assistant */}
      <section id="assistant" className="scroll-mt-20 border-t border-border">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-24 lg:grid-cols-2">
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-violet"><Sparkles className="h-4 w-4" /> AI assistant</div>
            <h2 className="font-display text-4xl font-bold leading-tight tracking-tight">Tell Claude what to post. It handles the rest.</h2>
            <p className="mt-5 text-lg leading-relaxed text-muted">
              Connect AppMaxing to Claude and work in plain English. It uploads fresh videos, writes hooks and captions that fit each product and fills the calendar following your spacing rules.
            </p>
            <ul className="mt-7 space-y-3 text-sm text-fg/90">
              {["Uploads new videos straight into the right product", "Writes three hook options per video", "Schedules across Pages without breaking your limits"].map((t) => (
                <li key={t} className="flex gap-2.5"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-volt" />{t}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6 shadow-[0_30px_90px_-40px_rgb(124_92_255/0.6)]">
            <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-violet/20 px-4 py-3 text-sm">
              I just added 6 new videos for the posture strap. Make hooks and post them on all fitness Pages next week, max 2 a day.
            </div>
            <div className="mt-4 max-w-[90%] rounded-2xl rounded-bl-md border border-border bg-bg-soft px-4 py-3 text-sm leading-relaxed text-fg/90">
              Done. I wrote hooks like <span className="text-volt">&ldquo;Your back after 8 hours at a desk&rdquo;</span> and scheduled 42 posts across 7 fitness Pages, Monday to Sunday, at least 3 hours apart on each Page.
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                {[["6", "videos"], ["7", "Pages"], ["42", "posts"]].map(([n, l]) => (
                  <div key={l} className="rounded-lg bg-card px-2 py-2"><div className="font-display text-lg font-bold text-volt">{n}</div><div className="text-subtle">{l}</div></div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 border-t border-border bg-bg-soft/40">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <SectionTitle kicker="Pricing" title="Simple plans that grow with your Pages" sub="Start free. Upgrade when you add more Pages. Cancel anytime." />
          <div className="mt-12"><Pricing /></div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 border-t border-border">
        <div className="mx-auto max-w-3xl px-5 py-24">
          <SectionTitle kicker="FAQ" title="Questions, answered" />
          <div className="mt-12 divide-y divide-border rounded-2xl border border-border bg-card">
            {faqs.map((f) => (
              <details key={f.q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <span className="text-xl leading-none text-muted transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="px-5 pb-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl border border-volt/30 bg-card px-8 py-16 text-center">
          <div className="absolute inset-0 bg-[radial-gradient(500px_250px_at_50%_0%,rgb(184_255_60/0.16),transparent),radial-gradient(500px_300px_at_100%_100%,rgb(124_92_255/0.22),transparent)]" />
          <div className="relative">
            <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Your next week of posts, done today.</h2>
            <p className="mx-auto mt-4 max-w-xl text-muted">Create your account in seconds with Google or Facebook and connect your first Page.</p>
            <Link href="/signup" className={buttonClass({ variant: "primary", size: "lg" }, "mt-8 h-12 px-7")}>
              Get started free <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}

function SectionTitle({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-volt">{kicker}</div>
      <h2 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl">{title}</h2>
      {sub && <p className="mt-4 text-lg text-muted">{sub}</p>}
    </div>
  );
}
