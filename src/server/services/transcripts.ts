import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { enqueue, latestJobFor } from "../jobs/queue";
import type { Word } from "@/lib/types";
import { currentUid } from "../scope";
import { getVideo } from "./videos";

/** In site, transcrierea se vede doar daca videoul e al contului curent. */
async function visible(videoId: string) {
  if ((await currentUid()) === null) return true;
  return !!(await getVideo(videoId));
}

const { transcripts } = schema;

export async function getTranscript(videoId: string) {
  if (!(await visible(videoId))) return null;
  const [row] = await getDb().select().from(transcripts).where(eq(transcripts.videoId, videoId)).limit(1);
  return row ?? null;
}

/** Cuvintele folosite la randare: corecturile tale, daca exista, altfel cele din Whisper. */
export async function effectiveWords(videoId: string): Promise<Word[]> {
  const t = await getTranscript(videoId);
  if (!t) return [];
  return t.editedWords ?? t.words;
}

export const wordsInput = z.array(
  z.object({ text: z.string().max(80), start: z.number().min(0), end: z.number().min(0) }),
);

export async function saveEditedWords(videoId: string, words: Word[] | null) {
  if (!(await visible(videoId))) return null;
  const parsed = words ? wordsInput.parse(words).filter((w) => w.text.trim()) : null;
  await getDb()
    .update(transcripts)
    .set({ editedWords: parsed, updatedAt: Date.now() })
    .where(eq(transcripts.videoId, videoId));
  return getTranscript(videoId);
}

export async function requestTranscription(videoId: string) {
  if (!(await visible(videoId))) throw new Error("Video not found");
  const last = await latestJobFor(videoId, "transcribe");
  if (last && (last.status === "queued" || last.status === "running")) return last.id;
  return enqueue("transcribe", videoId, {}, 3);
}

export async function upsertTranscript(videoId: string, data: { model: string; language: string | null; words: Word[] }) {
  await getDb()
    .insert(transcripts)
    .values({ id: `trs_${videoId}`, videoId, model: data.model, language: data.language, words: data.words })
    .onConflictDoUpdate({
      target: transcripts.videoId,
      set: { model: data.model, language: data.language, words: data.words, editedWords: null, updatedAt: Date.now() },
    });
}
