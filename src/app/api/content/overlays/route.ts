import { z } from "zod";
import { handle, ok, body } from "@/server/http";
import { createOverlays, deleteOverlays, listOverlays } from "@/server/services/content";

/** GET /api/content/overlays?workspaceId=&kind=account|content */
export async function GET(req: Request) {
  return handle(async () => {
    const u = new URL(req.url).searchParams;
    const kind = u.get("kind");
    return ok(listOverlays({ workspaceId: u.get("workspaceId") || undefined, kind: kind === "account" || kind === "content" ? kind : undefined }));
  });
}

/** POST { workspaceId, texts[], tags?, pageIds?, videoIds? }  sau  { delete: ids[] } */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<Record<string, unknown>>(req);
    if (b.delete) {
      await deleteOverlays(z.array(z.string()).max(1000).parse(b.delete));
      return ok({ ok: true });
    }
    return ok({ created: await createOverlays(b as never) });
  });
}
