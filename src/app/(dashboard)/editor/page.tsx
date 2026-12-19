import Link from "next/link";
import { Clapperboard } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { listEdits } from "@/server/services/edits";
import { listVideos } from "@/server/services/videos";
import { NewEditButton } from "@/components/library/video-actions";
import { fileUrl } from "@/server/config";
import { formatDuration, timeAgo } from "@/lib/utils";

export const metadata = { title: "Editor" };

export default async function EditorIndex() {
  const edits = await listEdits();
  const fresh = (await listVideos({ status: "transcribed" })).filter((v) => v.editCount === 0 && v.status === "ready").slice(0, 6);
  return (
    <>
      <PageHeader title="Editor" subtitle="Editurile tale. Fiecare edit poate genera cate o varianta pentru fiecare Pagina." />
      {fresh.length > 0 && (
        <div className="mb-8">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-subtle">Gata de editat</div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {fresh.map((v) => (
              <div key={v.id} className="flex items-center gap-3 rounded-xl border border-border bg-card/70 p-3">
                <div className="h-16 w-9 shrink-0 overflow-hidden rounded bg-bg-soft">{v.thumbPath && <img src={fileUrl(v.thumbPath)!} alt="" className="h-full w-full object-cover" />}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{v.title}</div>
                  <div className="text-xs text-subtle">{formatDuration(v.durationMs)} · transcris</div>
                </div>
                <NewEditButton videoId={v.id} />
              </div>
            ))}
          </div>
        </div>
      )}
      {edits.length === 0 ? (
        <EmptyState icon={<Clapperboard className="h-5 w-5" />} title="Niciun edit inca" text="Deschide un video din Biblioteca si apasa Edit nou."
          action={<LinkButton href="/library" variant="primary">Mergi la Biblioteca</LinkButton>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {edits.map(({ edit: e, video: v }) => (
            <Link key={e.id} href={`/editor/${e.id}`} className="group flex gap-3 rounded-xl border border-border bg-card/70 p-3 transition hover:border-border-strong hover:bg-card-hover">
              <div className="h-24 w-[54px] shrink-0 overflow-hidden rounded-md bg-bg-soft">{v.thumbPath && <img src={fileUrl(v.thumbPath)!} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0">
                <div className="truncate font-medium group-hover:text-volt">{e.name}</div>
                <div className="mt-0.5 truncate text-xs text-subtle">{v.title}</div>
                <div className="mt-2 line-clamp-2 text-xs text-muted">&ldquo;{e.hooks[0]?.text ?? "fara hook"}&rdquo;</div>
                <div className="mt-2 flex gap-1"><Badge>{e.hooks.length} hook</Badge><Badge>{timeAgo(e.updatedAt)}</Badge></div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
