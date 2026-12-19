import { handle, ok, err } from "@/server/http";
import { deleteRender, getRender } from "@/server/services/renders";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const r = await getRender((await params).id);
    return r ? ok(r) : err("Render inexistent", 404);
  });
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteRender((await params).id);
    return ok({ ok: true });
  });
}
