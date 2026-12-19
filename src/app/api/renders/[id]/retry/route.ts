import { handle, ok } from "@/server/http";
import { retryRender } from "@/server/services/renders";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await retryRender((await params).id);
    return ok({ ok: true });
  });
}
