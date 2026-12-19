/**
 * Shopify pe Pagina: magazinul (domeniul .myshopify.com) + un Admin API access token dintr-o aplicatie custom
 * (Settings > Apps > Develop apps, permisiunea read_orders). Arata comenzile si vanzarile din ultimele zile.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { decrypt, encrypt } from "../meta/crypto";
import { getPage } from "./pages";

const API_VERSION = process.env.SHOPIFY_API_VERSION ?? "2025-10";

export const shopifyInput = z.object({
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .transform((d) => d.replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
    .refine((d) => /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(d), "Use your store's .myshopify.com domain"),
  token: z.string().trim().min(10, "Paste the Admin API access token").max(200),
});

async function shopifyGet<T>(domain: string, token: string, path: string, params: Record<string, string>) {
  const u = new URL(`https://${domain}/admin/api/${API_VERSION}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, { headers: { "X-Shopify-Access-Token": token, Accept: "application/json" } });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) throw new Error("Shopify refused the token. Check it has the read_orders permission.");
    throw new Error(`Shopify answered ${res.status}: ${text.slice(0, 160)}`);
  }
  return (await res.json()) as T;
}

export async function connectShopify(pageId: string, raw: z.input<typeof shopifyInput>) {
  const page = await getPage(pageId);
  if (!page) throw new Error("Page not found");
  const data = shopifyInput.parse(raw);
  // Verificam token-ul inainte sa-l salvam.
  const shop = await shopifyGet<{ shop: { name: string; currency: string } }>(data.domain, data.token, "shop.json", { fields: "name,currency" });
  await getDb()
    .update(schema.pages)
    .set({ shopifyDomain: data.domain, shopifyTokenEnc: encrypt(data.token) })
    .where(eq(schema.pages.id, pageId));
  return { shop: shop.shop.name, currency: shop.shop.currency };
}

export async function disconnectShopify(pageId: string) {
  const page = await getPage(pageId);
  if (!page) throw new Error("Page not found");
  await getDb().update(schema.pages).set({ shopifyDomain: null, shopifyTokenEnc: null }).where(eq(schema.pages.id, pageId));
}

type Order = { id: number; created_at: string; total_price: string; currency: string; financial_status?: string };

/** Comenzi si vanzari pe ultimele `days` zile, total si pe zile. */
export async function shopifySales(pageId: string, days = 7) {
  const page = await getPage(pageId);
  if (!page?.shopifyDomain || !page.shopifyTokenEnc) return null;
  const token = decrypt(page.shopifyTokenEnc);
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const orders: Order[] = [];
  let pageInfo: string | null = null;
  for (let i = 0; i < 8; i++) {
    const params: Record<string, string> = pageInfo
      ? { limit: "250", page_info: pageInfo }
      : { limit: "250", status: "any", created_at_min: since, fields: "id,created_at,total_price,currency,financial_status" };
    const u = new URL(`https://${page.shopifyDomain}/admin/api/${API_VERSION}/orders.json`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const res = await fetch(u, { headers: { "X-Shopify-Access-Token": token, Accept: "application/json" } });
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "Shopify refused the token" : `Shopify answered ${res.status}`);
    const body = (await res.json()) as { orders: Order[] };
    orders.push(...body.orders);
    const next = /<[^>]*page_info=([^&>]+)[^>]*>;\s*rel="next"/.exec(res.headers.get("link") ?? "");
    pageInfo = next ? next[1] : null;
    if (!pageInfo) break;
  }
  const paid = orders.filter((o) => o.financial_status !== "voided" && o.financial_status !== "refunded");
  const byDay: Record<string, { orders: number; revenue: number }> = {};
  for (const o of paid) {
    const k = o.created_at.slice(0, 10);
    byDay[k] = byDay[k] ?? { orders: 0, revenue: 0 };
    byDay[k].orders++;
    byDay[k].revenue += Number(o.total_price) || 0;
  }
  return {
    domain: page.shopifyDomain,
    days,
    orders: paid.length,
    revenue: Math.round(paid.reduce((a, o) => a + (Number(o.total_price) || 0), 0) * 100) / 100,
    currency: paid[0]?.currency ?? null,
    byDay,
  };
}
