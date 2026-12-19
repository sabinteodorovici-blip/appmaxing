import { handle, ok, body } from "@/server/http";
import { deleteAccount, publicAccount, updateAccount } from "@/server/meta/accounts";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const a = await updateAccount((await params).id, await body(req));
    return ok(a ? publicAccount(a) : null);
  });
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteAccount((await params).id);
    return ok({ ok: true });
  });
}
