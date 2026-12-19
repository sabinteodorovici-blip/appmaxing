import { notFound } from "next/navigation";
import { TemplateEditor } from "@/components/templates/template-editor";
import { getTemplate } from "@/server/services/templates";
import { listVideos } from "@/server/services/videos";
import { effectiveWords } from "@/server/services/transcripts";
import { listAssets } from "@/server/services/assets";
import { fileUrl } from "@/server/config";
import { listWorkspaces } from "@/server/services/workspaces";

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTemplate(id);
  if (!t) notFound();
  const videos = (await listVideos())
    .filter((v) => v.status === "ready" && v.proxyPath)
    .sort((a, b) => Number(b.hasTranscript) - Number(a.hasTranscript))
    .slice(0, 20);
  const samples = await Promise.all(
    videos.map(async (v) => ({
      id: v.id, title: v.title, width: v.width ?? 1080, height: v.height ?? 1920, durationMs: v.durationMs ?? 0,
      proxyUrl: fileUrl(v.proxyPath), thumbUrl: fileUrl(v.thumbPath), words: await effectiveWords(v.id),
    })),
  );
  const [logos, workspaces] = await Promise.all([listAssets("logo"), listWorkspaces()]);
  return (
    <TemplateEditor template={{ id: t.id, name: t.name, spec: t.spec, isDefault: t.isDefault, workspaceIds: t.workspaceIds }} samples={samples}
      workspaces={workspaces.map((w) => ({ id: w.id, name: w.name, color: w.color }))}
      logos={logos.map((a) => ({ id: a.id, name: a.name, url: fileUrl(a.path)! }))} />
  );
}
