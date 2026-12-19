import { handle, ok, body } from "@/server/http";
import { deletePage, publicPage, updatePage } from "@/server/services/pages";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const p = (await updatePage((await params).id, await body(req)));
    return ok(p ? publicPage(p) : null);
  });
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deletePage((await params).id);
    return ok({ ok: true });
  });
}
