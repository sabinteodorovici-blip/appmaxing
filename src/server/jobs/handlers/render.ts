import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import { config, storageDirs } from "../../config";
import * as storage from "../../storage";
import { buildRenderArgs } from "../../media/graph";
import { detectSilences, ffmpeg } from "../../media/ffmpeg";
import { probe } from "../../media/ffprobe";
import { makeThumbnail } from "../../media/ingest";
import { buildAss, buildBlockProbeAss, buildHookProbeAss, hookBody, layoutHookBlocks, resolveHookEvents } from "../../media/ass/build";
import { planEmojiOverlays, probeBox } from "../../media/emoji";
import { groupLines, mapWords } from "@/lib/captions";
import { cutTime, mapCues, planMontage, type AiRecipe } from "@/lib/ai-influencer";
import { effectiveWords } from "../../services/transcripts";
import { getAsset } from "../../services/assets";
import type { JobContext } from "./types";

const { renders, edits, videos } = schema;

export async function handleRender({ job, signal, progress }: JobContext) {
  const db = getDb();
  const id = job.refId!;
  const [r] = await db.select().from(renders).where(eq(renders.id, id)).limit(1);
  if (!r || r.status === "canceled") return;
  const [edit] = await db.select().from(edits).where(eq(edits.id, r.editId)).limit(1);
  if (!edit) throw new Error("The edit was deleted");
  const [video] = await db.select().from(videos).where(eq(videos.id, edit.videoId)).limit(1);
  if (!video) throw new Error("The video was deleted");
  if (video.status !== "ready") throw new Error("The video hasn't finished importing yet");

  await db.update(renders).set({ status: "running", progress: 0, error: null }).where(eq(renders.id, id));

  try {
    const input = await storage.fetchLocal(video.originalPath);
    const src =
      video.width && video.height && video.durationMs != null
        ? { width: video.width, height: video.height, durationMs: video.durationMs, hasAudio: video.hasAudio }
        : await probe(input);
    const spec = r.specSnapshot;
    const variant = r.variantParams;

    const logo = spec.logo.enabled && spec.logo.assetId ? await getAsset(spec.logo.assetId) : null;
    const logoPath = logo ? await storage.fetchLocal(logo.path) : null;

    fs.mkdirSync(storageDirs.work, { recursive: true });
    const assPath = path.join(storageDirs.work, `${id}.ass`);
    const outputRel = `renders/${id}.mp4`;
    const output = storage.writablePath(outputRel);

    const planArgs: Parameters<typeof buildRenderArgs>[0] = {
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
    };
    const ai = variant.ai;
    if (ai) Object.assign(planArgs, await aiInputs(ai));
    let plan = buildRenderArgs(planArgs);
    if (ai?.montage) {
      const voice = planArgs.voicePath ?? (src.hasAudio ? input : null);
      const pauses = voice ? await detectSilences(voice, { startMs: plan.trimStartMs, durationMs: plan.trimEndMs - plan.trimStartMs, signal }) : [];
      ai.segments ??= planMontage({
        durationMs: plan.outDurationMs,
        silences: pauses.map((p) => ({ startMs: p.startMs / plan.speed, endMs: p.endMs / plan.speed })),
        seed: variant.seed,
        maxPunch: ai.montage.maxPunch,
      });
      planArgs.segments = ai.segments;
      plan = buildRenderArgs(planArgs);
      await db.update(renders).set({ variantParams: variant }).where(eq(renders.id, id));
    }
    const segments = ai?.segments ?? null;

    const words = mapWords(await effectiveWords(ai?.originalVideoId ?? video.id), plan.trimStartMs, plan.trimEndMs, plan.speed).map((w) =>
      segments ? { ...w, start: cutTime(w.start, segments), end: cutTime(w.end, segments) } : w,
    );
    const subtitles = ai?.subtitles?.length ? mapCues(ai.subtitles, { ...plan, segments }) : null;
    const lines = subtitles
      ? subtitles.map((c) => ({ start: c.startMs, end: c.endMs, words: [{ text: c.text, start: c.startMs, end: c.endMs }] }))
      : groupLines(words, spec.captions.maxWords, spec.captions.maxLineMs);
    let n = 0;
    const hooks = await layoutHookBlocks(spec, resolveHookEvents(edit.hooks, variant.hookTexts, plan.outDurationMs), (e) =>
      probeBox(buildBlockProbeAss(spec, e), `${id}-blk${n++}`),
    );
    const anim = spec.hook.animation;
    const emojiOverlays = spec.hook.enabled
      ? await planEmojiOverlays({
          hooks,
          probeAss: (e, only) => buildHookProbeAss(spec, e, only),
          emojisOf: (t) => hookBody(spec, t, "final").emojis,
          animDelayMs: anim === "pop" ? 260 : anim === "slide" ? 240 : anim === "fade" ? 120 : 0,
          workId: id,
        })
      : [];
    if (emojiOverlays.length) plan = buildRenderArgs({ ...planArgs, emojiOverlays });
    fs.writeFileSync(
      assPath,
      // O linie de subtitrare intreaga nu are cuvant activ, deci ramane in culoarea textului.
      buildAss({ spec, hooks, lines, highlightColor: subtitles ? spec.captions.color : variant.captionHighlight, durationMs: plan.outDurationMs }),
    );

    let lastWrite = 0;
    await ffmpeg(plan.args, {
      durationMs: plan.outDurationMs,
      signal,
      onProgress: (p) => {
        progress(p * 0.95);
        // Cu baza in cloud nu scriem la fiecare cadru: o data la ~2 secunde ajunge.
        if (Date.now() - lastWrite < 2000) return;
        lastWrite = Date.now();
        db.update(renders)
          .set({ progress: p * 0.95 })
          .where(eq(renders.id, id))
          .catch(() => {});
      },
    });

    const thumbRel = `thumbs/${id}.jpg`;
    await makeThumbnail(output, storage.writablePath(thumbRel), Math.min(1500, plan.outDurationMs / 2));
    fs.rmSync(assPath, { force: true });
    const sizeBytes = fs.statSync(output).size;
    await storage.commit(thumbRel, { keepLocal: !storage.isRemote() });
    await storage.commit(outputRel);
    await db
      .update(renders)
      .set({
        status: "done",
        progress: 1,
        outputPath: outputRel,
        thumbPath: thumbRel,
        durationMs: plan.outDurationMs,
        sizeBytes,
        finishedAt: Date.now(),
      })
      .where(eq(renders.id, id));
  } catch (e) {
    const canceled = signal.aborted;
    await db
      .update(renders)
      .set({ status: canceled ? "canceled" : "error", error: canceled ? null : (e as Error).message, finishedAt: Date.now() })
      .where(eq(renders.id, id));
    throw e;
  }
}

/** Fisierele de sunet ale unei reluari AI Influencer. */
async function aiInputs(ai: AiRecipe) {
  const file = async (assetId: string | null) => {
    if (!assetId) return null;
    const a = await getAsset(assetId);
    if (!a) throw new Error("The background sound or voice track was deleted");
    return storage.fetchLocal(a.path);
  };
  let voicePath = await file(ai.voiceAssetId);
  if (!voicePath && ai.originalVideoId) {
    const [o] = await getDb().select().from(videos).where(eq(videos.id, ai.originalVideoId)).limit(1);
    if (!o) throw new Error("The original video was deleted");
    if (o.hasAudio) voicePath = await storage.fetchLocal(o.originalPath);
  }
  return { voicePath, soundPath: await file(ai.soundAssetId) };
}
