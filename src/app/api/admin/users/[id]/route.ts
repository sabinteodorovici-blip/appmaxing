import { handle, ok, body } from "@/server/http";
import { adminDeleteUser, adminUpdateUser, publicUser } from "@/server/services/users";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const u = await adminUpdateUser((await params).id, await body(req));
    return ok(u ? publicUser(u) : null);
  });
}
export async function DELETE(_req: Request, { params }: Ctx) {
  return handle(async () => {
    await adminDeleteUser((await params).id);
    return ok({ ok: true });
  });
}
