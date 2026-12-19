import { handle, ok, body } from "@/server/http";
import { deleteOverlays, updateOverlay } from "@/server/services/content";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    await updateOverlay((await params).id, await body(req));
    return ok({ ok: true });
  });
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteOverlays([(await params).id]);
    return ok({ ok: true });
  });
}
