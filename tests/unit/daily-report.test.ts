import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-report-"));
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "pglite://memory";
process.env.STORAGE_DRIVER = "local";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.APPMAXING_DATA_DIR = tmp;

describe("raport zilnic", async () => {
  const { lastMidnight, isRecommendable, buildDailyReport } = await import("@/server/services/daily-report");
  const { createPage } = await import("@/server/services/pages");
  const { getDb, schema, runMigrations } = await import("@/server/db/client");
  await runMigrations();

  it("miezul noptii ora Romaniei (iarna UTC+2, vara UTC+3)", () => {
    expect(new Date(lastMidnight(Date.parse("2026-12-20T16:00:00Z"))).toISOString()).toBe("2026-12-19T22:00:00.000Z");
    expect(new Date(lastMidnight(Date.parse("2026-12-20T22:03:00Z"))).toISOString()).toBe("2026-12-20T22:00:00.000Z");
    expect(new Date(lastMidnight(Date.parse("2026-12-20T21:59:00Z"))).toISOString()).toBe("2026-12-19T22:00:00.000Z");
    expect(new Date(lastMidnight(Date.parse("2026-07-10T20:59:00Z"))).toISOString()).toBe("2026-07-09T21:00:00.000Z");
    expect(new Date(lastMidnight(Date.parse("2026-07-10T21:00:00Z"))).toISOString()).toBe("2026-07-10T21:00:00.000Z");
  });

  it("citeste verdictul de recomandari", () => {
    expect(isRecommendable("Recommendable")).toBe(true);
    expect(isRecommendable("Not recommendable")).toBe(false);
    expect(isRecommendable("Some of your content isn't recommended")).toBe(false);
    expect(isRecommendable(null)).toBe(null);
  });

  it("numara postarile din fereastra si foloseste eligibilitatea trimisa", async () => {
    const a = await createPage({ name: "Swole Pups Club", platform: "facebook" });
    const b = await createPage({ name: "Doorlore", platform: "facebook" });
    const db = getDb();
    await db.update(schema.pages).set({ tokenStatus: "ok", followers: 10 }).where((await import("drizzle-orm")).eq(schema.pages.id, a.id));
    await db.update(schema.pages).set({ tokenStatus: "invalid" }).where((await import("drizzle-orm")).eq(schema.pages.id, b.id));
    const end = Date.parse("2026-12-20T22:00:00Z");
    const [post] = await db.insert(schema.posts).values({ id: "post_r1", title: "t", seed: "s" } as never).returning();
    const mk = (id: string, pageId: string, status: string, at: number, extra: Record<string, unknown> = {}) =>
      db.insert(schema.postTargets).values({ id, postId: post.id, pageId, status, scheduledAt: at, ...extra } as never);
    await mk("t1", a.id, "published", end - 3600_000, { publishedAt: end - 3600_000, views: 50 });
    await mk("t2", a.id, "published", end - 2 * 86_400_000, { publishedAt: end - 2 * 86_400_000 });
    await mk("t3", b.id, "failed", end - 7200_000, { error: "Login expired" });

    const r = await buildDailyReport({ endAt: end, now: end + 60_000, eligibility: [{ page: "swole pups club", recommendation: "Recommendable" }] });
    const pa = r.pages.find((p) => p.id === a.id)!;
    const pb = r.pages.find((p) => p.id === b.id)!;
    expect(pa.published).toBe(1);
    expect(pa.reelViews).toBe(50);
    expect(pa.recommendation).toBe("Recommendable");
    expect(pa.ok).toBe(true);
    expect(pb.failed).toBe(1);
    expect(pb.ok).toBe(false);
    expect(pb.problems).toContain("Login expired");
    expect(r.eligibilityChecked).toBe(true);
    expect(r.text).toContain("Raport AppMaxing 20.12 00:00 - 21.12 00:00");
    expect(r.text).toContain("⚠️ Doorlore");
    expect(r.text).not.toContain("—");
    if (process.env.SHOW_REPORT) console.log(r.text);

    const r2 = await buildDailyReport({ endAt: end, now: end + 30 * 3600_000 });
    expect(r2.eligibilityChecked).toBe(false);
    expect(r2.text).toContain("n-am putut verifica azi");
    expect(r2.pages.find((p) => p.id === a.id)!.eligibilityFresh).toBe(false);
  });
});
