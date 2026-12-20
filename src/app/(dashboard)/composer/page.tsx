import { PageHeader } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { Composer } from "@/components/posts/composer";
import { listEdits } from "@/server/services/edits";
import { listPages } from "@/server/services/pages";
import { listRenders } from "@/server/services/renders";
import { fileUrl } from "@/server/config";
import { listWorkspaces } from "@/server/services/workspaces";

export const metadata = { title: "Composer" };

export default async function ComposerPage({ searchParams }: { searchParams: Promise<{ editId?: string; page?: string; ws?: string }> }) {
  const { editId, page, ws } = await searchParams;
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
      workspaceId: video.workspaceId ?? null,
      doneRenders: done.get(edit.id) ?? 0,
    }));
  const all = await listPages();
  const initialPages = page ? all.filter((p) => p.id === page).map((p) => p.id)
    : ws ? all.filter((p) => p.workspaceId === ws && p.active).map((p) => p.id) : undefined;
  const pages = all.map((p) => ({
    id: p.id, name: p.name, platform: p.platform, active: p.active, postsPerDay: p.postsPerDay, timezone: p.timezone, hashtags: p.hashtags, workspaceId: p.workspaceId ?? null,
  }));
  const workspaces = (await listWorkspaces()).map((w) => ({ id: w.id, name: w.name }));
  return (
    <>
      <PageHeader title="Composer" subtitle="One video, every Page: a unique caption, a unique video variant and spaced-out times for each."
        action={<LinkButton href="/calendar" variant="secondary">Calendar</LinkButton>} />
      <Composer edits={edits} pages={pages} workspaces={workspaces} initialWorkspace={ws ?? (page ? all.find((p) => p.id === page)?.workspaceId ?? undefined : undefined)} initialEditId={editId} initialPages={initialPages?.length ? initialPages : undefined} />
    </>
  );
}
