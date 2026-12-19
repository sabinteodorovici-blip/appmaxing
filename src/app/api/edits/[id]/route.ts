import { handle, ok, err, body } from "@/server/http";
import { deleteEdit, getEdit, updateEdit } from "@/server/services/edits";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const e = await getEdit((await params).id);
    return e ? ok(e) : err("Edit inexistent", 404);
  });
}
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => ok(updateEdit((await params).id, await body(req))));
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteEdit((await params).id);
    return ok({ ok: true });
  });
}
