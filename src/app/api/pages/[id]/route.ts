import { handle, ok, body } from "@/server/http";
import { deletePage, updatePage } from "@/server/services/pages";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => ok(updatePage((await params).id, await body(req))));
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deletePage((await params).id);
    return ok({ ok: true });
  });
}
