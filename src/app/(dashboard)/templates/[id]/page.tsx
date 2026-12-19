import { notFound } from "next/navigation";
import { TemplateEditor } from "@/components/templates/template-editor";
import { getTemplate } from "@/server/services/templates";
import { listVideos } from "@/server/services/videos";
import { effectiveWords } from "@/server/services/transcripts";
import { listAssets } from "@/server/services/assets";
import { fileUrl } from "@/server/config";

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = getTemplate(id);
  if (!t) notFound();
  const samples = listVideos()
    .filter((v) => v.status === "ready" && v.proxyPath)
    .sort((a, b) => Number(b.hasTranscript) - Number(a.hasTranscript))
    .slice(0, 20)
    .map((v) => ({
      id: v.id, title: v.title, width: v.width ?? 1080, height: v.height ?? 1920, durationMs: v.durationMs ?? 0,
      proxyUrl: fileUrl(v.proxyPath), thumbUrl: fileUrl(v.thumbPath), words: effectiveWords(v.id),
    }));
  return (
    <TemplateEditor template={{ id: t.id, name: t.name, spec: t.spec, isDefault: t.isDefault }} samples={samples}
      logos={listAssets("logo").map((a) => ({ id: a.id, name: a.name, url: fileUrl(a.path)! }))} />
  );
}
