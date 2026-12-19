import { handle, ok, body } from "@/server/http";
import { deleteDescriptions, updateDescription } from "@/server/services/content";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    await updateDescription((await params).id, await body(req));
    return ok({ ok: true });
  });
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteDescriptions([(await params).id]);
    return ok({ ok: true });
  });
}
