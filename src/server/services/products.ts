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

export function listProducts() {
  const db = getDb();
  return db
    .select({
      id: products.id,
      name: products.name,
      sku: products.sku,
      url: products.url,
      image: products.image,
      notes: products.notes,
      createdAt: products.createdAt,
      videoCount: sql<number>`(select count(*) from videos v where v.product_id = "products"."id")`,
    })
    .from(products)
    .orderBy(desc(products.createdAt))
    .all();
}

export function getProduct(id: string) {
  return getDb().select().from(products).where(eq(products.id, id)).get() ?? null;
}

export function createProduct(input: z.infer<typeof productInput>) {
  const data = productInput.parse(input);
  const id = newId("prd");
  getDb().insert(products).values({ id, ...data }).run();
  return getProduct(id)!;
}

export function updateProduct(id: string, input: Partial<z.infer<typeof productInput>>) {
  const data = productInput.partial().parse(input);
  getDb().update(products).set(data).where(eq(products.id, id)).run();
  return getProduct(id);
}

export function deleteProduct(id: string) {
  getDb().delete(products).where(eq(products.id, id)).run();
}
