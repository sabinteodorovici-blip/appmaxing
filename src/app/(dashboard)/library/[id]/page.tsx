import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Captions, Loader2 } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge, StatusBadge, PlatformBadge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { VideoMetaForm } from "@/components/library/video-meta-form";
import { TranscriptEditor } from "@/components/library/transcript-editor";
import { NewEditButton, TranscribeButton } from "@/components/library/video-actions";
import { AutoRefresh } from "@/components/library/auto-refresh";
import { getVideo } from "@/server/services/videos";
import { productOptions } from "@/server/services/products";
import { getTranscript } from "@/server/services/transcripts";
import { editsForVideo } from "@/server/services/edits";
import { listRenders } from "@/server/services/renders";
import { latestJobFor } from "@/server/jobs/queue";
import { fileUrl } from "@/server/config";
import { formatBytes, formatDuration, timeAgo } from "@/lib/utils";

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) notFound();
  const [products, transcript, tJob, edits, allRenders] = await Promise.all([
    productOptions(),
    getTranscript(id),
    latestJobFor(id, "transcribe"),
    editsForVideo(id),
    listRenders({ limit: 500 }),
  ]);
  const transcribing = tJob && (tJob.status === "queued" || tJob.status === "running");
  const editIds = new Set(edits.map((e) => e.id));
  const renders = allRenders.filter((r) => editIds.has(r.render.editId)).slice(0, 12);

  return (
    <>
      <AutoRefresh active={video.status === "importing" || !!transcribing} />
      <Link href="/library" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="h-4 w-4" /> Biblioteca
      </Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{video.title}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <StatusBadge status={video.status} />
            <span>{formatDuration(video.durationMs)}</span>·<span>{video.width}x{video.height}</span>·<span>{video.fps} fps</span>·
            <span>{formatBytes(video.sizeBytes)}</span>·<span>{video.hasAudio ? "cu sunet" : "fara sunet"}</span>·<span>importat {timeAgo(video.createdAt)}</span>
          </div>
        </div>
        <NewEditButton videoId={id} disabled={video.status !== "ready"} />
      </div>
      {video.error && <div className="mb-6 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{video.error}</div>}

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className="space-y-6">
          <Card className="overflow-hidden p-2">
            <div className="flex aspect-[9/16] items-center justify-center overflow-hidden rounded-lg bg-black">
              {video.proxyPath ? (
                <video id="source-video" src={fileUrl(video.proxyPath)!} controls playsInline className="max-h-full max-w-full" poster={fileUrl(video.thumbPath) ?? undefined} />
              ) : (
                <div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Pregatesc preview-ul</div>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Detalii" />
            <div className="p-5">
              <VideoMetaForm video={video} products={products} />
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title={<span className="flex items-center gap-2"><Captions className="h-4 w-4 text-volt" /> Transcript</span>}
              subtitle={transcript ? `${transcript.model} · ${transcript.language ?? "?"} · ${(transcript.editedWords ?? transcript.words).length} cuvinte${transcript.editedWords ? " · corectat manual" : ""}` : "Whisper local, cu timp pe fiecare cuvant"}
              action={!transcript && !transcribing && video.hasAudio && video.status === "ready" ? <TranscribeButton videoId={id} /> : undefined} />
            <div className="p-5">
              {transcribing ? (
                <div className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin text-volt" /> Whisper transcrie... ({tJob!.status === "queued" ? "in coada" : "ruleaza"})</div>
              ) : transcript ? (
                <TranscriptEditor key={transcript.updatedAt} videoId={id} words={transcript.editedWords ?? transcript.words} edited={!!transcript.editedWords} videoSelector="#source-video" />
              ) : tJob?.status === "error" ? (
                <div className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{tJob.error}</div>
              ) : !video.hasAudio ? (
                <p className="text-sm text-muted">Videoul nu are sunet, deci nu are subtitrari. Hook-urile merg in continuare.</p>
              ) : (
                <p className="text-sm text-muted">Transcrierea porneste automat dupa import.</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Edituri" subtitle="Fiecare edit = video + template + hook-uri. Din el generezi variantele." />
            {edits.length === 0 ? (
              <p className="p-5 text-sm text-muted">Niciun edit inca. Apasa Edit nou.</p>
            ) : (
              <ul className="divide-y divide-border">
                {edits.map((e) => (
                  <li key={e.id} className="flex items-center justify-between px-5 py-3">
                    <div>
                      <div className="text-sm font-medium">{e.name}</div>
                      <div className="text-xs text-subtle">modificat {timeAgo(e.updatedAt)} · {e.hooks.length} hook-uri</div>
                    </div>
                    <LinkButton href={`/editor/${e.id}`} size="sm">Deschide</LinkButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {renders.length > 0 && (
            <Card>
              <CardHeader title="Randari" action={<Link href="/renders" className="text-[13px] text-volt hover:underline">Toate</Link>} />
              <div className="grid grid-cols-3 gap-3 p-5 sm:grid-cols-4 xl:grid-cols-6">
                {renders.map(({ render: r, pageName, platform }) => (
                  <a key={r.id} href={r.outputPath ? fileUrl(r.outputPath)! : undefined} target="_blank" className="group">
                    <div className="aspect-[9/16] overflow-hidden rounded-lg border border-border bg-bg-soft">
                      {r.thumbPath && <img src={fileUrl(r.thumbPath)!} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <div className="mt-1 flex items-center gap-1"><PlatformBadge platform={platform} /></div>
                    <div className="truncate text-xs text-muted">{pageName ?? "Master"}</div>
                  </a>
                ))}
              </div>
            </Card>
          )}
          {video.tags.length > 0 && <div className="flex flex-wrap gap-1">{video.tags.map((t) => <Badge key={t}>#{t}</Badge>)}</div>}
        </div>
      </div>
    </>
  );
}
