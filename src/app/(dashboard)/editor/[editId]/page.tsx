import { notFound } from "next/navigation";
import { Editor } from "@/components/editor/editor";
import { getEdit } from "@/server/services/edits";
import { getVideo } from "@/server/services/videos";
import { effectiveWords, getTranscript } from "@/server/services/transcripts";
import { listTemplates } from "@/server/services/templates";
import { listAssets } from "@/server/services/assets";
import { listPages } from "@/server/services/pages";
import { fileUrl } from "@/server/config";

export const metadata = { title: "Editor" };

export default async function EditorPage({ params }: { params: Promise<{ editId: string }> }) {
  const { editId } = await params;
  const edit = getEdit(editId);
  if (!edit) notFound();
  const video = getVideo(edit.videoId);
  if (!video) notFound();
  return (
    <Editor
      edit={{ id: edit.id, name: edit.name, templateId: edit.templateId, overrides: edit.overrides, hooks: edit.hooks, trimStartMs: edit.trimStartMs, trimEndMs: edit.trimEndMs }}
      video={{
        id: video.id, title: video.title, width: video.width ?? 1080, height: video.height ?? 1920, durationMs: video.durationMs ?? 0,
        proxyUrl: fileUrl(video.proxyPath), thumbUrl: fileUrl(video.thumbPath), hasTranscript: !!getTranscript(video.id),
      }}
      words={effectiveWords(video.id)}
      templates={listTemplates().map((t) => ({ id: t.id, name: t.name, spec: t.spec, isDefault: t.isDefault }))}
      logos={listAssets("logo").map((a) => ({ id: a.id, name: a.name, url: fileUrl(a.path)! }))}
      pages={listPages(true).map((p) => ({ id: p.id, name: p.name, platform: p.platform }))}
    />
  );
}
