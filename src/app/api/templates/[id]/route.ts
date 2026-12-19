import { handle, ok, err, body } from "@/server/http";
import { deleteTemplate, getTemplate, updateTemplate } from "@/server/services/templates";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const t = await getTemplate((await params).id);
    return t ? ok(t) : err("Template inexistent", 404);
  });
}
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => ok(updateTemplate((await params).id, await body(req))));
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteTemplate((await params).id);
    return ok({ ok: true });
  });
}
