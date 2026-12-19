import { handle, ok } from "@/server/http";
import { checkBasicAuth, unauthorized } from "@/server/auth";
import { deleteAsset } from "@/server/services/assets";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!checkBasicAuth(req)) return unauthorized();
  return handle(async () => {
    deleteAsset((await params).id);
    return ok({ ok: true });
  });
}
