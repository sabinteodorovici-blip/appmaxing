import { handle, ok } from "@/server/http";
import { removeSound } from "@/server/services/ai-influencer";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await removeSound((await params).id);
    return ok({ ok: true });
  });
}
