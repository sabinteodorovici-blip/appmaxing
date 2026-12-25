import { handle, ok, body, err } from "@/server/http";
import { deleteClient, updateClient } from "@/server/services/clients";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const c = await updateClient((await params).id, await body(req));
    return c ? ok(c) : err("Client not found", 404);
  });
}
export async function DELETE(_req: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteClient((await params).id);
    return ok({ ok: true });
  });
}
