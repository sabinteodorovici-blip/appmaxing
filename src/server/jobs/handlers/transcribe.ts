import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import { config, storageDirs } from "../../config";
import { extractAudio } from "../../media/ingest";
import { transcribe } from "../../media/whisper";
import { upsertTranscript } from "../../services/transcripts";
import * as storage from "../../storage";
import type { JobContext } from "./types";

const { videos } = schema;

export async function handleTranscribe({ job, signal, progress }: JobContext) {
  const db = getDb();
  const id = job.refId!;
  const [v] = await db.select().from(videos).where(eq(videos.id, id)).limit(1);
  if (!v) return;
  if (!v.hasAudio) throw new Error("The video has no audio, nothing to transcribe");
  // WAV-ul e doar in cache-ul local; daca lipseste (alt worker, cache curatat) il refacem din original.
  const audioRel = v.audioPath ?? `audio/${id}.wav`;
  const wav = storage.localPath(audioRel);
  if (!fs.existsSync(wav)) {
    await extractAudio(await storage.fetchLocal(v.originalPath), storage.writablePath(audioRel), signal);
    if (!v.audioPath) await db.update(videos).set({ audioPath: audioRel }).where(eq(videos.id, id));
  }
  progress(0.1);
  const result = await transcribe(wav, path.join(storageDirs.transcripts, id), signal);
  await upsertTranscript(id, {
    model: path.basename(config.whisperModel),
    language: result.language ?? config.whisperLanguage,
    words: result.words,
  });
}
