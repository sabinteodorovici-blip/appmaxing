import { PageHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Composer } from "@/components/posts/composer";
import { listEdits } from "@/server/services/edits";
import { listPages } from "@/server/services/pages";
import { listRenders } from "@/server/services/renders";
import { fileUrl } from "@/server/config";

export const metadata = { title: "Composer" };

export default async function ComposerPage({ searchParams }: { searchParams: Promise<{ editId?: string }> }) {
  const { editId } = await searchParams;
  const done = new Map<string, number>();
  for (const r of (await listRenders({ limit: 5000 }))) if (r.render.status === "done") done.set(r.render.editId, (done.get(r.render.editId) ?? 0) + 1);
  const edits = (await listEdits())
    .filter(({ video }) => video.status === "ready")
    .map(({ edit, video }) => ({
      id: edit.id,
      name: edit.name,
      videoTitle: video.title,
      thumbUrl: fileUrl(video.thumbPath),
      durationMs: video.durationMs,
      doneRenders: done.get(edit.id) ?? 0,
    }));
  const pages = (await listPages()).map((p) => ({
    id: p.id, name: p.name, platform: p.platform, active: p.active, postsPerDay: p.postsPerDay, timezone: p.timezone, hashtags: p.hashtags,
  }));
  return (
    <>
      <PageHeader title="Composer" subtitle="Un video, toate Paginile: caption unic, varianta video unica si ore esalonate pentru fiecare."
        action={<LinkButton href="/calendar" variant="secondary">Calendar</LinkButton>} />
      <Composer edits={edits} pages={pages} initialEditId={editId} />
    </>
  );
}
