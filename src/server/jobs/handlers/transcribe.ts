import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import { config, fromStorageRel, storageDirs, toStorageRel } from "../../config";
import { extractAudio } from "../../media/ingest";
import { transcribe } from "../../media/whisper";
import { upsertTranscript } from "../../services/transcripts";
import type { JobContext } from "./types";

const { videos } = schema;

export async function handleTranscribe({ job, signal, progress }: JobContext) {
  const db = getDb();
  const id = job.refId!;
  const v = db.select().from(videos).where(eq(videos.id, id)).get();
  if (!v) return;
  if (!v.hasAudio) throw new Error("Videoul nu are sunet, nu am ce transcrie");
  let wav = v.audioPath ? fromStorageRel(v.audioPath) : null;
  if (!wav || !fs.existsSync(wav)) {
    wav = path.join(storageDirs.audio, `${id}.wav`);
    await extractAudio(fromStorageRel(v.originalPath), wav, signal);
    db.update(videos).set({ audioPath: toStorageRel(wav) }).where(eq(videos.id, id)).run();
  }
  progress(0.1);
  const result = await transcribe(wav, path.join(storageDirs.transcripts, id), signal);
  upsertTranscript(id, {
    model: path.basename(config.whisperModel),
    language: result.language ?? config.whisperLanguage,
    words: result.words,
  });
}
