import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import { fromStorageRel, storageDirs, toStorageRel } from "../../config";
import { probe } from "../../media/ffprobe";
import { extractAudio, makeProxy, makeThumbnail } from "../../media/ingest";
import { enqueue } from "../queue";
import type { JobContext } from "./types";

const { videos } = schema;

export async function handleIngest({ job, signal, progress }: JobContext) {
  const db = getDb();
  const id = job.refId!;
  const v = db.select().from(videos).where(eq(videos.id, id)).get();
  if (!v) return;
  const input = fromStorageRel(v.originalPath);
  try {
    const info = await probe(input);
    db.update(videos)
      .set({ width: info.width, height: info.height, durationMs: info.durationMs, fps: info.fps, hasAudio: info.hasAudio })
      .where(eq(videos.id, id))
      .run();
    progress(0.05);

    const thumb = path.join(storageDirs.thumbs, `${id}.jpg`);
    await makeThumbnail(input, thumb, Math.min(1000, info.durationMs / 3));
    db.update(videos).set({ thumbPath: toStorageRel(thumb) }).where(eq(videos.id, id)).run();
    progress(0.1);

    const proxy = path.join(storageDirs.proxies, `${id}.mp4`);
    await makeProxy(input, proxy, { ...info, signal, onProgress: (p) => progress(0.1 + p * 0.8) });

    let audioRel: string | null = null;
    if (info.hasAudio) {
      const wav = path.join(storageDirs.audio, `${id}.wav`);
      await extractAudio(input, wav, signal);
      audioRel = toStorageRel(wav);
    }
    db.update(videos)
      .set({ proxyPath: toStorageRel(proxy), audioPath: audioRel, status: "ready", error: null })
      .where(eq(videos.id, id))
      .run();
    if (info.hasAudio) enqueue("transcribe", id, {}, 3);
  } catch (e) {
    db.update(videos).set({ status: "error", error: (e as Error).message }).where(eq(videos.id, id)).run();
    throw e;
  }
}
