import { notFound } from "next/navigation";
import { Editor } from "@/components/editor/editor";
import { getEdit } from "@/server/services/edits";
import { getVideo } from "@/server/services/videos";
import { effectiveWords, getTranscript } from "@/server/services/transcripts";
import { listTemplates } from "@/server/services/templates";
import { listAssets } from "@/server/services/assets";
import { listPages } from "@/server/services/pages";
import { fileUrl } from "@/server/config";
import { listWorkspaces } from "@/server/services/workspaces";

export const metadata = { title: "Editor" };

export default async function EditorPage({ params }: { params: Promise<{ editId: string }> }) {
  const { editId } = await params;
  const edit = await getEdit(editId);
  if (!edit) notFound();
  const video = await getVideo(edit.videoId);
  if (!video) notFound();
  const [transcript, words, templates, logos, pages, workspaces] = await Promise.all([
    getTranscript(video.id),
    effectiveWords(video.id),
    listTemplates(),
    listAssets("logo"),
    listPages(true),
    listWorkspaces(),
  ]);
  return (
    <Editor
      edit={{ id: edit.id, name: edit.name, templateId: edit.templateId, overrides: edit.overrides, hooks: edit.hooks, trimStartMs: edit.trimStartMs, trimEndMs: edit.trimEndMs }}
      video={{
        id: video.id, title: video.title, width: video.width ?? 1080, height: video.height ?? 1920, durationMs: video.durationMs ?? 0,
        proxyUrl: fileUrl(video.proxyPath), thumbUrl: fileUrl(video.thumbPath), hasTranscript: !!transcript,
      }}
      words={words}
      templates={templates.map((t) => ({ id: t.id, name: t.name, spec: t.spec, isDefault: t.isDefault, workspaceIds: t.workspaceIds }))}
      workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))}
      workspaceId={video.workspaceId}
      logos={logos.map((a) => ({ id: a.id, name: a.name, url: fileUrl(a.path)! }))}
      pages={pages.map((p) => ({ id: p.id, name: p.name, platform: p.platform, workspaceId: p.workspaceId }))}
    />
  );
}
