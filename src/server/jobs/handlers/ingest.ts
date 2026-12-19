import fs from "node:fs";
import { eq } from "drizzle-orm";
import { config } from "../../config";
import { getDb, schema } from "../../db/client";
import { probe } from "../../media/ffprobe";
import { extractAudio, makeProxy, makeThumbnail } from "../../media/ingest";
import * as storage from "../../storage";
import { enqueue } from "../queue";
import type { JobContext } from "./types";

const { videos } = schema;

export async function handleIngest({ job, signal, progress }: JobContext) {
  const db = getDb();
  const id = job.refId!;
  const [v] = await db.select().from(videos).where(eq(videos.id, id)).limit(1);
  if (!v) return;
  try {
    const input = await storage.fetchLocal(v.originalPath);
    const info = await probe(input);
    await db
      .update(videos)
      .set({
        width: info.width,
        height: info.height,
        durationMs: info.durationMs,
        fps: info.fps,
        hasAudio: info.hasAudio,
        sizeBytes: fs.statSync(input).size,
      })
      .where(eq(videos.id, id));
    progress(0.05);

    const thumbRel = `thumbs/${id}.jpg`;
    await makeThumbnail(input, storage.writablePath(thumbRel), Math.min(1000, info.durationMs / 3));
    await storage.commit(thumbRel);
    await db.update(videos).set({ thumbPath: thumbRel }).where(eq(videos.id, id));
    progress(0.1);

    const proxyRel = `proxies/${id}.mp4`;
    await makeProxy(input, storage.writablePath(proxyRel), { ...info, signal, onProgress: (p) => progress(0.1 + p * 0.8) });
    // Proxy-ul e doar pentru preview in browser; worker-ul nu are nevoie de el local.
    await storage.commit(proxyRel, { keepLocal: !storage.isRemote() });

    // Audio-ul WAV ramane doar local (e mare si il foloseste doar Whisper), nu se urca in cloud.
    let audioRel: string | null = null;
    if (info.hasAudio) {
      audioRel = `audio/${id}.wav`;
      await extractAudio(input, storage.writablePath(audioRel), signal);
    }
    await db
      .update(videos)
      .set({ proxyPath: proxyRel, audioPath: audioRel, status: "ready", error: null })
      .where(eq(videos.id, id));
    if (info.hasAudio && config.autoTranscribe) await enqueue("transcribe", id, {}, 3);
  } catch (e) {
    await db.update(videos).set({ status: "error", error: (e as Error).message }).where(eq(videos.id, id));
    throw e;
  }
}
