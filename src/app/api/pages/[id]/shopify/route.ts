import { handle, ok, body } from "@/server/http";
import { connectShopify, disconnectShopify, shopifySales } from "@/server/services/shopify";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  return handle(async () => {
    const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get("days") ?? 7)));
    return ok(await shopifySales((await params).id, days));
  });
}
export async function POST(req: Request, { params }: Ctx) {
  return handle(async () => ok(await connectShopify((await params).id, await body(req))));
}
export async function DELETE(_req: Request, { params }: Ctx) {
  return handle(async () => {
    await disconnectShopify((await params).id);
    return ok({ ok: true });
  });
}
