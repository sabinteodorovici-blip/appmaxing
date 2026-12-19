import { handle, ok } from "@/server/http";
import { isAuthorized, unauthorized } from "@/server/auth";
import { deleteAsset } from "@/server/services/assets";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAuthorized(req))) return unauthorized();
  return handle(async () => {
    await deleteAsset((await params).id);
    return ok({ ok: true });
  });
}
