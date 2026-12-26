import Link from "next/link";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { AiTag } from "@/components/ui/ai-tag";
import { Badge } from "@/components/ui/badge";
import { ConnectCta } from "@/components/analytics/actions";
import { Avatar } from "@/components/analytics/bits";
import { PlatformIcon } from "@/components/brand/platform-icons";
import { MarkSwitch } from "@/components/ai-influencer/mark";
import { me } from "@/server/services/users";
import { aiOverview } from "@/server/services/ai-influencer";

export const metadata = { title: "AI Influencer" };

export default async function AiInfluencerPage() {
  const user = await me();
  if (user?.role !== "admin") notFound();
  const all = await aiOverview();
  const marked = all.filter((a) => a.aiInfluencer);
  const rest = all.filter((a) => !a.aiInfluencer);
  const ideas = marked.flatMap((a) => a.credits.map((c) => ({ ...c, account: a.name, pageId: a.id })));
  return (
    <>
      <PageHeader title="AI Influencer" subtitle="Reels that catch on are posted again once, 7 days later, as a new version made for free. Only admins see this." />
      {all.length === 0 ? (
        <EmptyState icon={<Sparkles className="h-5 w-5" />} title="No accounts yet" text="Connect a Facebook or Instagram account, then mark it as AI Influencer." action={<ConnectCta />} />
      ) : (
        <div className="space-y-5">
          {marked.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              {marked.map((a) => (
                <Card key={a.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <Avatar src={a.avatarUrl} name={a.name} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/pages/${a.id}?tab=ai`} className="flex items-center gap-1.5 font-medium hover:underline"><PlatformIcon platform={a.platform} className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{a.name}</span></Link>
                      <AiTag className="mt-1" />
                    </div>
                    <Badge tone={a.settings.autopilot ? "volt" : "neutral"}>{a.settings.autopilot ? "Autopilot on" : "Autopilot off"}</Badge>
                  </div>
                  <dl className="mt-4 grid grid-cols-4 gap-2 text-xs">
                    {[["Caught on", a.caught], ["Queued", a.queued], ["Reposted", a.posted], ["Need you", a.needsYou]].map(([k, v]) => (
                      <div key={k}><dt className="text-subtle">{k}</dt><dd className="mt-0.5 text-base font-semibold tabular-nums">{v}</dd></div>
                    ))}
                  </dl>
                  <Link href={`/pages/${a.id}?tab=ai`} className="mt-3 inline-block text-[13px] text-volt hover:underline">Open rules and plan</Link>
                </Card>
              ))}
            </div>
          )}
          {ideas.length > 0 && (
            <Card>
              <CardHeader title="Ideas that cost credits" subtitle="Nothing here is ever generated from AppMaxing. Answer on the reel, then it is made by hand." />
              <ul className="divide-y divide-border">
                {ideas.map((i) => (
                  <li key={`${i.externalId}:${i.key}`} className="px-5 py-3 text-sm">
                    <Link href={`/pages/${i.pageId}?tab=ai`} className="hover:underline">{i.text}</Link>
                    <div className="mt-0.5 truncate text-xs text-subtle">{i.account} · {i.title}</div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {rest.length > 0 && (
            <Card>
              <CardHeader title={marked.length ? "Other accounts" : "Mark an account"} subtitle="Turn it on for accounts run by an AI character. Marking starts nothing." />
              <ul className="divide-y divide-border">
                {rest.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
                    <Avatar src={a.avatarUrl} name={a.name} className="h-8 w-8" />
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm"><PlatformIcon platform={a.platform} className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{a.name}</span></span>
                    <MarkSwitch pageId={a.id} name={a.name} marked={false} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
