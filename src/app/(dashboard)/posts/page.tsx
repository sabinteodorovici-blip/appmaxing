import { CalendarDays, PenSquare } from "lucide-react";
import { PageHeader, Stat } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { PostsList } from "@/components/posts/posts-list";
import { RulesCard } from "@/components/posts/rules-card";
import { listPosts, queueStats } from "@/server/services/posts";
import { getSchedulerRules } from "@/server/services/settings";
import { publisherMode } from "@/server/publish";
import { listPages } from "@/server/services/pages";
import { isMetaConnected } from "@/server/meta/publisher";

export const metadata = { title: "Postari" };

function inText(ts: number | null) {
  if (!ts) return "nimic programat";
  return new Date(ts).toLocaleString("ro-RO", { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ highlight?: string }> }) {
  const { highlight } = await searchParams;
  const stats = (await queueStats());
  const s = stats.byStatus;
  const pages = (await listPages(true));
  return (
    <>
      <PageHeader title="Postari" subtitle="Coada de publicare pe Pagini: programate, publicate, esuate."
        action={
          <>
            <LinkButton href="/calendar" variant="secondary"><CalendarDays className="h-4 w-4" /> Calendar</LinkButton>
            <LinkButton href="/composer" variant="primary"><PenSquare className="h-4 w-4" /> Postare noua</LinkButton>
          </>
        } />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Programate" value={s.scheduled ?? 0} accent hint={`urmatoarea: ${inText(stats.nextAt)}`} />
        <Stat label="Publicate" value={s.published ?? 0} hint={`${s.publishing ?? 0} in curs`} />
        <Stat label="Esuate" value={s.failed ?? 0} hint="deschide postarea pentru detalii" />
        <Stat label="Draft" value={s.draft ?? 0} hint={`${s.canceled ?? 0} anulate`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <PostsList initial={(await listPosts({ limit: 200 }))} highlight={highlight} />
        <div className="xl:sticky xl:top-20 xl:self-start">
          <RulesCard initial={(await getSchedulerRules())} mode={(await publisherMode())} connected={pages.filter(isMetaConnected).length} total={pages.length} />
        </div>
      </div>
    </>
  );
}
