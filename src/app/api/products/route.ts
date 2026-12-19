import { handle, ok, body } from "@/server/http";
import { createProduct, listProducts, productInput } from "@/server/services/products";

export async function GET() {
  return handle(() => ok(listProducts()));
}

export async function POST(req: Request) {
  return handle(async () => ok(createProduct(productInput.parse(await body(req))), { status: 201 }));
}
