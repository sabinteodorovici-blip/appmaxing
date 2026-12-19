import { handle, ok, body } from "@/server/http";
import { getTranscript, saveEditedWords } from "@/server/services/transcripts";
import type { Word } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => ok(getTranscript((await params).id)));
}

/** PUT { words: Word[] | null }  (null = revino la textul Whisper) */
export async function PUT(req: Request, { params }: Ctx) {
  return handle(async () => {
    const b = await body<{ words: Word[] | null }>(req);
    return ok(saveEditedWords((await params).id, b.words ?? null));
  });
}
