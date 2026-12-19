import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";

const { products } = schema;

export const productInput = z.object({
  name: z.string().min(1).max(200),
  sku: z.string().max(100).nullish(),
  url: z.string().max(500).nullish(),
  image: z.string().max(500).nullish(),
  notes: z.string().max(2000).nullish(),
});

export async function listProducts() {
  return getDb()
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      url: products.url,
      image: products.image,
      notes: products.notes,
      createdAt: products.createdAt,
      videoCount: sql<number>`(select count(*)::int from videos v where v.product_id = "products"."id")`,
    })
    .from(products)
    .orderBy(desc(products.createdAt));
}

export async function getProduct(id: string) {
  const [row] = await getDb().select().from(products).where(eq(products.id, id)).limit(1);
  return row ?? null;
}

export async function createProduct(input: z.infer<typeof productInput>) {
  const data = productInput.parse(input);
  const id = newId("prd");
  await getDb().insert(products).values({ id, ...data });
  return (await getProduct(id))!;
}

export async function updateProduct(id: string, input: Partial<z.infer<typeof productInput>>) {
  const data = productInput.partial().parse(input);
  if (Object.keys(data).length) await getDb().update(products).set(data).where(eq(products.id, id));
  return getProduct(id);
}

export async function deleteProduct(id: string) {
  await getDb().delete(products).where(eq(products.id, id));
}
