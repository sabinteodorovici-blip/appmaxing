import { handle, ok } from "@/server/http";
import { deleteAsset } from "@/server/services/assets";

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    deleteAsset((await params).id);
    return ok({ ok: true });
  });
}
