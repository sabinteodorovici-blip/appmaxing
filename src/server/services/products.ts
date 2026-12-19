import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import { currentUid, ownedBy } from "../scope";

const { products, videos } = schema;
export type Product = typeof products.$inferSelect;

export const PRODUCT_STATUSES = ["active", "testing", "winner", "paused", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

const tagList = z
  .array(z.string().trim().min(1).max(40))
  .max(30)
  .transform((t) => [...new Set(t.map(normTag).filter(Boolean))]);

export const productInput = z.object({
  name: z.string().trim().min(1).max(200),
  sku: z.string().max(100).nullish(),
  url: z.string().max(500).nullish(),
  image: z.string().max(500).nullish(),
  notes: z.string().max(2000).nullish(),
  description: z.string().max(4000).nullish(),
  category: z.string().trim().max(80).nullish(),
  price: z.number().min(0).max(1_000_000).nullish(),
  currency: z.string().trim().toUpperCase().length(3).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
  tags: tagList.optional(),
  angles: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
});
export type ProductInput = z.input<typeof productInput>;

export function normTag(t: string) {
  return t.trim().replace(/^#/, "").toLowerCase().replace(/\s+/g, "-").slice(0, 40);
}

export type ProductFilter = {
  q?: string;
  category?: string;
  status?: string; // un status sau "all"; implicit ascunde arhivatele
  tag?: string;
  sort?: "recent" | "name" | "videos";
};

const videoCount = sql<number>`(select count(*) from videos v where v.product_id = "products"."id")`;
const readyCount = sql<number>`(select count(*) from videos v where v.product_id = "products"."id" and v.status = 'ready')`;
const editCount = sql<number>`(select count(*) from edits e join videos v on e.video_id = v.id where v.product_id = "products"."id")`;
const renderCount = sql<number>`(select count(*) from renders r join edits e on r.edit_id = e.id join videos v on e.video_id = v.id where v.product_id = "products"."id" and r.status = 'done')`;
const coverThumb = sql<string | null>`(select v.thumb_path from videos v where v.product_id = "products"."id" and v.thumb_path is not null order by v.created_at desc limit 1)`;

export async function listProducts(f: ProductFilter = {}) {
  const conds: SQL[] = [];
  const own = await ownedBy(products.ownerId);
  if (own) conds.push(own);
  if (f.q) {
    const q = `%${f.q}%`;
    conds.push(or(ilike(products.name, q), ilike(products.sku, q), sql`${products.tags}::text ilike ${q}`, ilike(products.category, q))!);
  }
  if (f.category) conds.push(eq(products.category, f.category));
  if (f.tag) conds.push(sql`${products.tags} @> ${JSON.stringify([normTag(f.tag)])}::jsonb`);
  if (f.status && f.status !== "all") conds.push(eq(products.status, f.status));
  else if (!f.status) conds.push(sql`${products.status} != 'archived'`);
  const order =
    f.sort === "name" ? [asc(products.name)] : f.sort === "videos" ? [desc(videoCount), asc(products.name)] : [desc(products.createdAt)];
  const rows = await getDb()
    .select({ product: products, videoCount, readyCount, editCount, renderCount, coverThumb })
    .from(products)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(...order);
  return rows.map((r) => ({
    ...r.product,
    videoCount: Number(r.videoCount),
    readyCount: Number(r.readyCount),
    editCount: Number(r.editCount),
    renderCount: Number(r.renderCount),
    coverThumb: r.coverThumb,
  }));
}
export type ProductListItem = Awaited<ReturnType<typeof listProducts>>[number];

/** Lista scurta pentru selecturi (include si arhivatele, ca sa nu dispara din formulare). */
export async function productOptions() {
  return getDb()
    .select({ id: products.id, name: products.name, status: products.status })
    .from(products)
    .where(await ownedBy(products.ownerId))
    .orderBy(asc(products.name));
}

export async function getProduct(id: string) {
  const [row] = await getDb()
    .select()
    .from(products)
    .where(and(eq(products.id, id), await ownedBy(products.ownerId)))
    .limit(1);
  return row ?? null;
}

export async function findProductByName(name: string) {
  const [row] = await getDb().select().from(products).where(and(sql`lower(${products.name}) = lower(${name.trim()})`, await ownedBy(products.ownerId))).limit(1);
  return row ?? null;
}

export async function createProduct(input: ProductInput) {
  const data = productInput.parse(input);
  const id = newId("prd");
  await getDb().insert(products).values({ id, ownerId: await currentUid(), ...data });
  return (await getProduct(id))!;
}

export async function updateProduct(id: string, input: Partial<ProductInput>) {
  const data = productInput.partial().parse(input);
  if (!(await getProduct(id))) return null;
  await getDb()
    .update(products)
    .set({ ...data, updatedAt: Date.now() })
    .where(eq(products.id, id));
  return getProduct(id);
}

export async function deleteProduct(id: string) {
  await getDb()
    .delete(products)
    .where(and(eq(products.id, id), await ownedBy(products.ownerId)));
}

export async function productCategories() {
  const rows = await getDb()
    .select({ category: products.category, n: sql<number>`count(*)` })
    .from(products)
    .where(and(sql`${products.category} is not null and ${products.category} != ''`, await ownedBy(products.ownerId)))
    .groupBy(products.category)
    .orderBy(asc(products.category));
  return rows.map((r) => ({ name: r.category!, count: Number(r.n) }));
}

export async function productTags() {
  const set = new Set<string>();
  for (const r of await getDb().select({ tags: products.tags }).from(products).where(await ownedBy(products.ownerId))) r.tags.forEach((t) => set.add(t));
  return [...set].sort();
}

export async function productStatusCounts() {
  const out: Record<string, number> = {};
  const rows = await getDb()
    .select({ s: products.status, n: sql<number>`count(*)` })
    .from(products)
    .where(await ownedBy(products.ownerId))
    .groupBy(products.status);
  for (const r of rows) out[r.s] = Number(r.n);
  return out;
}

/** Leaga (sau dezleaga, cu productId null) mai multe videouri de un produs dintr-o data. */
export async function assignVideosToProduct(videoIds: string[], productId: string | null) {
  if (productId && !(await getProduct(productId))) throw new Error("Product not found");
  if (!videoIds.length) return 0;
  const rows = await getDb()
    .update(videos)
    .set({ productId })
    .where(and(inArray(videos.id, videoIds), await ownedBy(videos.ownerId)))
    .returning({ id: videos.id });
  return rows.length;
}

/** Adauga si/sau scoate taguri pe mai multe videouri. */
export async function tagVideos(videoIds: string[], add: string[] = [], remove: string[] = []) {
  const addN = add.map(normTag).filter(Boolean);
  const remN = new Set(remove.map(normTag));
  const db = getDb();
  let changed = 0;
  const rows = videoIds.length ? await db.select({ id: videos.id, tags: videos.tags }).from(videos).where(and(inArray(videos.id, videoIds), await ownedBy(videos.ownerId))) : [];
  for (const r of rows) {
    const next = [...new Set([...r.tags.filter((t) => !remN.has(t)), ...addN])].slice(0, 30);
    if (next.join("\u0000") !== r.tags.join("\u0000")) {
      await db.update(videos).set({ tags: next }).where(eq(videos.id, r.id));
      changed++;
    }
  }
  return changed;
}

/** Rezumat pentru Claude / dashboard: produsul plus cate videouri are in fiecare stadiu. */
export async function productSummary(id: string) {
  const p = (await listProducts({ status: "all" })).find((x) => x.id === id);
  if (!p) return null;
  const vids = await getDb()
    .select({ id: videos.id, title: videos.title, status: videos.status, source: videos.source, tags: videos.tags, durationMs: videos.durationMs })
    .from(videos)
    .where(eq(videos.productId, id))
    .orderBy(desc(videos.createdAt));
  return { ...p, videos: vids };
}
