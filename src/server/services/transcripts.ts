import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { enqueue, latestJobFor } from "../jobs/queue";
import type { Word } from "@/lib/types";

const { transcripts } = schema;

export function getTranscript(videoId: string) {
  return getDb().select().from(transcripts).where(eq(transcripts.videoId, videoId)).get() ?? null;
}

/** Cuvintele folosite la randare: corecturile tale, daca exista, altfel cele din Whisper. */
export function effectiveWords(videoId: string): Word[] {
  const t = getTranscript(videoId);
  if (!t) return [];
  return t.editedWords ?? t.words;
}

export const wordsInput = z.array(
  z.object({ text: z.string().max(80), start: z.number().min(0), end: z.number().min(0) }),
);

export function saveEditedWords(videoId: string, words: Word[] | null) {
  const parsed = words ? wordsInput.parse(words).filter((w) => w.text.trim()) : null;
  getDb()
    .update(transcripts)
    .set({ editedWords: parsed, updatedAt: Date.now() })
    .where(eq(transcripts.videoId, videoId))
    .run();
  return getTranscript(videoId);
}

export function requestTranscription(videoId: string) {
  const last = latestJobFor(videoId, "transcribe");
  if (last && (last.status === "queued" || last.status === "running")) return last.id;
  return enqueue("transcribe", videoId, {}, 3);
}

export function upsertTranscript(videoId: string, data: { model: string; language: string | null; words: Word[] }) {
  const db = getDb();
  const existing = getTranscript(videoId);
  if (existing) {
    db.update(transcripts)
      .set({ model: data.model, language: data.language, words: data.words, editedWords: null, updatedAt: Date.now() })
      .where(eq(transcripts.videoId, videoId))
      .run();
  } else {
    db.insert(transcripts)
      .values({ id: `trs_${videoId}`, videoId, model: data.model, language: data.language, words: data.words })
      .run();
  }
}
