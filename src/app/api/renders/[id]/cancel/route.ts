import { handle, ok } from "@/server/http";
import { cancelRender } from "@/server/services/renders";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await cancelRender((await params).id);
    return ok({ ok: true });
  });
}
