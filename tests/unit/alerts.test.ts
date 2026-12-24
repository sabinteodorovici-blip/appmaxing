import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-alerts-"));
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "pglite://memory";
process.env.STORAGE_DRIVER = "local";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.APPMAXING_DATA_DIR = tmp;
process.env.APPMAXING_SECRET = "0123456789abcdef0123456789abcdef";
process.env.TELEGRAM_BOT_TOKEN = "bot-token";
process.env.TELEGRAM_CHAT_ID = "42";

const MIN = 60_000;
const T0 = Date.parse("2026-12-24T08:00:00Z");

type Reel = { id: string; views: number; description?: string; created_time?: string };
/** Lumea din afara: Meta, Telegram si magazinul. */
const world = {
  reels: [] as Reel[],
  telegramOk: true,
  shopStatus: 200,
  checkout: "ok" as "ok" | "cart" | "blocked" | "nopay",
  available: true,
  sent: [] as string[],
};

const page = (body: string, status = 200) => new Response(body, { status });

async function fakeFetch(input: string | URL, init?: RequestInit) {
  const u = new URL(String(input));
  if (u.hostname === "api.telegram.org") {
    if (!world.telegramOk) return Response.json({ ok: false, description: "Too Many Requests" }, { status: 429 });
    world.sent.push((JSON.parse(String(init?.body)) as { text: string }).text);
    return Response.json({ ok: true });
  }
  if (u.hostname === "graph.facebook.com") {
    return u.pathname.endsWith("/video_reels") ? Response.json({ data: world.reels }) : Response.json({ name: "One More Walk" });
  }
  if (u.hostname === "shop.test") {
    if (u.pathname === "/products/harness") return page("produs", world.shopStatus);
    if (u.pathname.endsWith("/graphql.json")) {
      if (world.checkout === "blocked") return page("", 403);
      const { query, variables } = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, string> };
      expect(query).toContain("country: US");
      if (query.includes("cartCreate")) {
        expect(variables.id).toBe("v7");
        const ok = world.checkout === "ok";
        return Response.json({ data: { cartCreate: { cart: { checkoutUrl: "https://shop.test/cart/c/x", totalQuantity: ok ? 1 : 0 }, userErrors: [], warnings: ok ? [] : [{ message: "already sold out" }] } } });
      }
      const paymentSettings = { acceptedCardBrands: world.checkout === "nopay" ? [] : ["VISA"], supportedDigitalWallets: [] };
      return Response.json({ data: { shop: { paymentSettings }, product: { variants: { nodes: [{ id: "v1", availableForSale: false }, { id: "v7", availableForSale: world.available }] } } } });
    }
  }
  throw new Error(`fetch neasteptat: ${u}`);
}

describe("alerte Telegram", async () => {
  const { runAlerts, updateAlertsConfig } = await import("@/server/services/alerts");
  const { createPage } = await import("@/server/services/pages");
  const { createWorkspace } = await import("@/server/services/workspaces");
  const { encrypt } = await import("@/server/meta/crypto");
  const { getDb, schema, runMigrations } = await import("@/server/db/client");
  await runMigrations();
  const db = getDb();
  const ws = await createWorkspace({ name: "One More Walk", productLink: "https://shop.test/products/harness" });
  const p = await createPage({ name: "SwolePup Gang", platform: "facebook", workspaceId: ws.id });
  await db.update(schema.pages).set({ externalId: "111", accessTokenEnc: encrypt("page-token"), tokenStatus: "ok" }).where(eq(schema.pages.id, p.id));
  await db.insert(schema.posts).values({ id: "post_1", title: "Labrador pe scari", seed: "s" });
  const target = (id: string, status: string, at: number, extra: Partial<typeof schema.postTargets.$inferInsert> = {}) =>
    db.insert(schema.postTargets).values({ id, postId: "post_1", pageId: p.id, status, scheduledAt: at, ...extra });
  const beat = (at: number) =>
    db.insert(schema.workers).values({ id: "mac", lastSeen: at, startedAt: at }).onConflictDoUpdate({ target: schema.workers.id, set: { lastSeen: at } });

  beforeEach(async () => {
    vi.stubGlobal("fetch", fakeFetch);
    Object.assign(world, { reels: [], telegramOk: true, shopStatus: 200, checkout: "ok", available: true, sent: [] });
    await db.delete(schema.settings);
    await db.delete(schema.postTargets);
    await beat(T0 + 365 * 86_400_000);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("anunta o singura data un reel care trece de prag, nu si pe cele vechi", async () => {
    world.reels = [{ id: "vechi", views: 7307 }, { id: "nou", views: 4938, description: "She can climb again\n#dog", created_time: "2026-12-24T01:00:00+0000" }];
    await runAlerts({ now: T0 });
    expect(world.sent).toEqual([]);
    world.reels[1].views = 5123;
    await runAlerts({ now: T0 + 10 * MIN }); // views-urile se citesc la 30 de minute
    expect(world.sent).toEqual([]);
    await runAlerts({ now: T0 + 30 * MIN });
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]).toContain("One More Walk: 5.123 views");
    expect(world.sent[0]).toContain("„She can climb again”");
    expect(world.sent[0]).toContain("Postat acum 8 ore");
    expect(world.sent[0]).toContain("https://www.facebook.com/reel/nou");
    world.reels[1].views = 9000;
    await runAlerts({ now: T0 + 60 * MIN });
    expect(world.sent).toHaveLength(1);
  });

  it("reincearca mesajul daca Telegram a picat", async () => {
    await runAlerts({ now: T0 });
    world.reels = [{ id: "r", views: 6000 }];
    world.telegramOk = false;
    expect((await runAlerts({ now: T0 + 30 * MIN })).errors).toHaveLength(1);
    world.telegramOk = true;
    await runAlerts({ now: T0 + 60 * MIN });
    expect(world.sent).toHaveLength(1);
  });

  it("anunta postarile esuate noi si pe cele neiesite cu worker-ul oprit", async () => {
    await target("vechi", "failed", T0 - 60 * MIN, { error: "x" });
    await runAlerts({ now: T0 });
    expect(world.sent).toEqual([]);
    await target("nou", "failed", T0, { startedAt: T0, error: "Login expired" });
    await target("intarziat", "scheduled", T0);
    await runAlerts({ now: T0 + 30 * MIN });
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]).toContain("Login expired");
    await beat(T0);
    await runAlerts({ now: T0 + 40 * MIN });
    await runAlerts({ now: T0 + 50 * MIN });
    expect(world.sent).toHaveLength(2);
    expect(world.sent[1]).toContain("worker-ul de pe Mac e oprit");
    // Reincercata si esuata din nou = alerta noua.
    await db.update(schema.postTargets).set({ startedAt: T0 + 55 * MIN }).where(eq(schema.postTargets.id, "nou"));
    await runAlerts({ now: T0 + 60 * MIN });
    expect(world.sent).toHaveLength(3);
  });

  it("magazinul cazut: mesaj la a doua verificare, apoi cand revine", async () => {
    world.shopStatus = 402;
    await runAlerts({ now: T0 });
    expect(world.sent).toEqual([]);
    await runAlerts({ now: T0 + 10 * MIN });
    await runAlerts({ now: T0 + 20 * MIN });
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]).toContain("Magazin căzut: One More Walk (shop.test)");
    world.shopStatus = 200;
    await runAlerts({ now: T0 + 30 * MIN });
    await runAlerts({ now: T0 + 40 * MIN });
    expect(world.sent).toHaveLength(2);
    expect(world.sent[1]).toContain("pornit din nou");
  });

  it("checkout: cazut, indisponibil in SUA, fara plati, iar blocarea ca robot nu e alarma", async () => {
    expect((await runAlerts({ now: T0, dryRun: true })).shops?.map((s) => s.status)).toEqual(["ok", "ok"]);
    world.checkout = "blocked";
    expect((await runAlerts({ now: T0, dryRun: true })).shops?.[1].status).toBe("unknown");
    Object.assign(world, { available: false, checkout: "ok" });
    expect((await runAlerts({ now: T0, dryRun: true })).shops?.[1].reason).toContain("nu se poate cumpăra din SUA");
    Object.assign(world, { available: true, checkout: "nopay" });
    expect((await runAlerts({ now: T0, dryRun: true })).shops?.[1].reason).toContain("nu mai acceptă plăți");
    world.checkout = "cart";
    await runAlerts({ now: T0 });
    await runAlerts({ now: T0 + 10 * MIN }); // un esec se reverifica imediat, nu peste o ora
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]).toMatch(/Checkout căzut[\s\S]*already sold out/);
  });

  it("workspace-urile ignorate nu trimit nimic si dryRun nu tine minte", async () => {
    world.reels = [{ id: "r", views: 100 }];
    await runAlerts({ now: T0 });
    world.reels = [{ id: "r", views: 9000 }];
    world.shopStatus = 500;
    const dry = await runAlerts({ now: T0 + 30 * MIN, dryRun: true });
    expect(dry.sent).toHaveLength(1);
    expect(world.sent).toEqual([]);
    await updateAlertsConfig({ mutedWorkspaceIds: [ws.id] });
    const res = await runAlerts({ now: T0 + 30 * MIN });
    await runAlerts({ now: T0 + 40 * MIN });
    expect(res.shops).toEqual([]);
    expect(world.sent).toEqual([]);
  });

  it("ruta de cron cere secretul", async () => {
    const { POST } = await import("@/app/api/cron/alerts/route");
    const { write } = await import("@/server/services/settings");
    const call = (auth?: string) => POST(new Request("https://x.test/api/cron/alerts", { method: "POST", headers: auth ? { authorization: auth } : {} }));
    expect((await call("Bearer null")).status).toBe(401);
    await write("cronSecret", "s3cret");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer gresit")).status).toBe(401);
    expect((await call("Bearer s3cret")).status).toBe(200);
  });
});
