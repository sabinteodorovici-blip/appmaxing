import { z } from "zod";
import { handle, ok, body } from "@/server/http";
import { createDescriptions, deleteDescriptions, listDescriptions } from "@/server/services/content";

/** GET /api/content/descriptions?workspaceId= */
export async function GET(req: Request) {
  return handle(async () => {
    const u = new URL(req.url).searchParams;
    return ok(listDescriptions({ workspaceId: u.get("workspaceId") || undefined }));
  });
}

/** POST { workspaceId, texts[], tags?, pageIds? }  sau  { delete: ids[] } */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<Record<string, unknown>>(req);
    if (b.delete) {
      await deleteDescriptions(z.array(z.string()).max(1000).parse(b.delete));
      return ok({ ok: true });
    }
    return ok({ created: await createDescriptions(b as never) });
  });
}
