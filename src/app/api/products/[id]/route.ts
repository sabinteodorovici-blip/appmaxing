import { handle, ok, err, body } from "@/server/http";
import { deleteProduct, productSummary, updateProduct } from "@/server/services/products";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const p = await productSummary((await params).id);
    return p ? ok(p) : err("Produs inexistent", 404);
  });
}
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => ok(await updateProduct((await params).id, await body(req))));
}
export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteProduct((await params).id);
    return ok({ ok: true });
  });
}
