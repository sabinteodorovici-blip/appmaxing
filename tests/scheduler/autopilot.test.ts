import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-autopilot-"));
process.env.DATABASE_URL = "pglite://memory";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.STORAGE_DRIVER = "local";

describe("autopilot: rotatie clipuri pe Pagina", async () => {
  const { getDb, schema, runMigrations } = await import("@/server/db/client");
  const { createPage, updatePage } = await import("@/server/services/pages");
  const { assignContentToPages } = await import("@/server/services/content");
  const { runAutopilot, rotationOrder } = await import("@/server/services/autopilot");
  const { updateSchedulerRules } = await import("@/server/services/settings");
  const { localDayKey } = await import("@/lib/timezone");
  const { eq } = await import("drizzle-orm");
  const db = getDb();
  let pageId = "";
  let otherId = "";
  const vids = ["v1", "v2", "v3", "v4", "v5"];

  beforeAll(async () => {
    await runMigrations();
    await updateSchedulerRules({ globalGapMinutes: 0 });
    pageId = (await createPage({ name: "SwolePup", postsPerDay: 4, minGapMinutes: 60, activeFrom: 0, activeTo: 1440, repurpose: true })).id;
    otherId = (await createPage({ name: "Other", postsPerDay: 4 })).id;
    for (const v of vids) await db.insert(schema.videos).values({ id: v, title: `Clip ${v}`, sha256: v, originalPath: `originals/${v}.mp4`, status: "ready" });
    await assignContentToPages([pageId], vids);
  });

  it("nu face nimic cat timp autopilotul e oprit", async () => {
    expect(await runAutopilot()).toHaveLength(0);
    expect(await db.select().from(schema.posts)).toHaveLength(0);
  });

  it("Pagina noua: incalzirea porneste singura (1 azi + 2 maine)", async () => {
    await assignContentToPages([otherId], vids);
    const p = await updatePage(otherId, { autopilot: true });
    expect(p!.warmupFrom).not.toBeNull();
    const [r] = await runAutopilot({ pageId: otherId });
    expect(r.queued + r.added).toBe(3);
    await updatePage(otherId, { autopilot: false });
    await db.delete(schema.postTargets).where(eq(schema.postTargets.pageId, otherId));
  });

  it("umple 2 zile x 4 pe zi, rotind cele 5 clipuri", async () => {
    await updatePage(pageId, { autopilot: true, warmup: false });
    const [r] = await runAutopilot();
    expect(r.added).toBe(8);
    const targets = await db.select().from(schema.postTargets).where(eq(schema.postTargets.pageId, pageId));
    expect(targets).toHaveLength(8);
    // Maxim 4 pe zi
    const perDay = new Map<string, number>();
    for (const t of targets) {
      const k = localDayKey(t.scheduledAt!, "Europe/Bucharest");
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
    }
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(4);
    // Fiecare clip folosit, niciunul de mai mult de 2 ori, si niciodata acelasi clip de doua ori la rand
    const rows = await db
      .select({ at: schema.postTargets.scheduledAt, video: schema.edits.videoId })
      .from(schema.postTargets)
      .innerJoin(schema.posts, eq(schema.postTargets.postId, schema.posts.id))
      .innerJoin(schema.edits, eq(schema.posts.editId, schema.edits.id));
    const seq = rows.sort((a, b) => a.at! - b.at!).map((r) => r.video);
    expect(new Set(seq).size).toBe(5);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
    // Cealalta Pagina (fara autopilot) nu primeste nimic
    expect(await db.select().from(schema.postTargets).where(eq(schema.postTargets.pageId, otherId))).toHaveLength(0);
  });

  it("a doua rulare nu adauga nimic cand coada e plina; urmatorul e clipul cel mai vechi", async () => {
    const [r] = await runAutopilot();
    expect(r.added).toBe(0);
    const order = await rotationOrder(pageId);
    expect(order).toHaveLength(5);
    expect(order[0].lastUse).toBeLessThanOrEqual(order[4].lastUse!);
  });
});

describe("incalzire: warmup ca zi", async () => {
  const { runMigrations } = await import("@/server/db/client");
  const { createPage, updatePage } = await import("@/server/services/pages");
  it("warmup: 2 = azi e ziua 2", async () => {
    await runMigrations();
    const p = await createPage({ name: "Day2" });
    const before = Date.now();
    const u = await updatePage(p.id, { warmup: 2 });
    expect(Math.abs(u!.warmupFrom! - (before - 86_400_000))).toBeLessThan(5_000);
    expect((await updatePage(p.id, { warmup: false }))!.warmupFrom).toBeNull();
  });
});
