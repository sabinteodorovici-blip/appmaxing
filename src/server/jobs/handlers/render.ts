import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import { config, fromStorageRel, storageDirs, toStorageRel } from "../../config";
import { buildRenderArgs } from "../../media/graph";
import { ffmpeg } from "../../media/ffmpeg";
import { probe } from "../../media/ffprobe";
import { makeThumbnail } from "../../media/ingest";
import { buildAss, resolveHookEvents } from "../../media/ass/build";
import { groupLines, mapWords } from "@/lib/captions";
import { effectiveWords } from "../../services/transcripts";
import { getAsset } from "../../services/assets";
import type { JobContext } from "./types";

const { renders, edits, videos } = schema;

export async function handleRender({ job, signal, progress }: JobContext) {
  const db = getDb();
  const id = job.refId!;
  const r = db.select().from(renders).where(eq(renders.id, id)).get();
  if (!r || r.status === "canceled") return;
  const edit = db.select().from(edits).where(eq(edits.id, r.editId)).get();
  if (!edit) throw new Error("Editul a fost sters");
  const video = db.select().from(videos).where(eq(videos.id, edit.videoId)).get();
  if (!video) throw new Error("Videoul a fost sters");
  if (video.status !== "ready") throw new Error("Videoul nu e inca importat complet");

  db.update(renders).set({ status: "running", progress: 0, error: null }).where(eq(renders.id, id)).run();

  try {
    const input = fromStorageRel(video.originalPath);
    const src =
      video.width && video.height && video.durationMs != null
        ? { width: video.width, height: video.height, durationMs: video.durationMs, hasAudio: video.hasAudio }
        : await probe(input);
    const spec = r.specSnapshot;
    const variant = r.variantParams;

    const logo = spec.logo.enabled && spec.logo.assetId ? getAsset(spec.logo.assetId) : null;
    const logoPath = logo ? fromStorageRel(logo.path) : null;

    fs.mkdirSync(storageDirs.work, { recursive: true });
    const assPath = path.join(storageDirs.work, `${id}.ass`);
    const output = path.join(storageDirs.renders, `${id}.mp4`);

    const plan = buildRenderArgs({
      input,
      src,
      spec,
      variant,
      editTrimStartMs: edit.trimStartMs,
      editTrimEndMs: edit.trimEndMs,
      logoPath,
      assPath,
      fontsDir: config.fontsDir,
      output,
      encoder: config.videoEncoder,
    });

    const words = mapWords(effectiveWords(video.id), plan.trimStartMs, plan.trimEndMs, plan.speed);
    const lines = groupLines(words, spec.captions.maxWords, spec.captions.maxLineMs);
    const hooks = resolveHookEvents(edit.hooks, variant.hookTexts, plan.outDurationMs);
    fs.writeFileSync(
      assPath,
      buildAss({ spec, hooks, lines, highlightColor: variant.captionHighlight, durationMs: plan.outDurationMs }),
    );

    await ffmpeg(plan.args, {
      durationMs: plan.outDurationMs,
      signal,
      onProgress: (p) => {
        progress(p * 0.97);
        db.update(renders).set({ progress: p * 0.97 }).where(eq(renders.id, id)).run();
      },
    });

    const thumb = path.join(storageDirs.thumbs, `${id}.jpg`);
    await makeThumbnail(output, thumb, Math.min(1500, plan.outDurationMs / 2));
    fs.rmSync(assPath, { force: true });
    db.update(renders)
      .set({
        status: "done",
        progress: 1,
        outputPath: toStorageRel(output),
        thumbPath: toStorageRel(thumb),
        durationMs: plan.outDurationMs,
        sizeBytes: fs.statSync(output).size,
        finishedAt: Date.now(),
      })
      .where(eq(renders.id, id))
      .run();
  } catch (e) {
    const canceled = signal.aborted;
    db.update(renders)
      .set({ status: canceled ? "canceled" : "error", error: canceled ? null : (e as Error).message, finishedAt: Date.now() })
      .where(eq(renders.id, id))
      .run();
    throw e;
  }
}
