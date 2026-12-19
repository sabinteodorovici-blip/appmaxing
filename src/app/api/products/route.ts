import { handle, ok, body } from "@/server/http";
import { createProduct, listProducts, productInput, type ProductFilter } from "@/server/services/products";

/** GET /api/products?q=&category=&status=(all|active|...)&tag=&sort=(recent|name|videos) */
export async function GET(req: Request) {
  return handle(async () => {
    const sp = new URL(req.url).searchParams;
    const f: ProductFilter = {
      q: sp.get("q") ?? undefined,
      category: sp.get("category") ?? undefined,
      status: sp.get("status") ?? undefined,
      tag: sp.get("tag") ?? undefined,
      sort: (sp.get("sort") as ProductFilter["sort"]) ?? undefined,
    };
    return ok(await listProducts(f));
  });
}

export async function POST(req: Request) {
  return handle(async () => ok(await createProduct(productInput.parse(await body(req))), { status: 201 }));
}
