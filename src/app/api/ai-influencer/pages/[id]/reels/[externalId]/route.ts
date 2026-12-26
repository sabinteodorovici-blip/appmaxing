import { body, handle, ok } from "@/server/http";
import { updateAiItem, type aiItemInput } from "@/server/services/ai-influencer";
import type { z } from "zod";

type Ctx = { params: Promise<{ id: string; externalId: string }> };

/** PATCH { action: "dismiss" | "restore" | "approve" | "link" | "credit", ... } pe un reel original. */
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const { id, externalId } = await params;
    return ok(await updateAiItem(id, externalId, await body<z.input<typeof aiItemInput>>(req)));
  });
}
