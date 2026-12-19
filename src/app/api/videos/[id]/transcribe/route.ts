import { handle, ok } from "@/server/http";
import { requestTranscription } from "@/server/services/transcripts";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => ok({ jobId: requestTranscription((await params).id) }));
}
