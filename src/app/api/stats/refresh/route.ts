import { z } from "zod";
import { body, handle, ok } from "@/server/http";
import { resyncMeta } from "@/server/meta/resync";

/** Resync: verifica acum in Meta Paginile contului curent si corecteaza ce e diferit. */
export async function POST(req: Request) {
  return handle(async () => {
    const { pageId } = z.object({ pageId: z.string().optional() }).parse((await body(req)) ?? {});
    return ok(await resyncMeta({ pageId }));
  });
}
export const maxDuration = 120;
