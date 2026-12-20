import { describe, expect, it } from "vitest";
import { boostTimes, DEFAULT_OUTLIER_CONFIG, findOutliers, median, type PublishedTarget } from "@/lib/outliers";

const H = 3_600_000;
const now = 1_800_000_000_000;
const mk = (id: string, pageId: string, hoursAgo: number, views: number | null): PublishedTarget => ({ id, pageId, publishedAt: now - hoursAgo * H, views });

describe("outliers", () => {
  it("mediana", () => {
    expect(median([])).toBe(0);
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it("gaseste postarea de peste 3x mediana, doar in fereastra 6h-72h", () => {
    const base = Array.from({ length: 10 }, (_, i) => mk(`b${i}`, "p1", 200 - i * 10, 1000 + i * 50));
    const list = [...base, mk("hit", "p1", 24, 9000), mk("tooNew", "p1", 2, 50000), mk("small", "p1", 20, 2000)];
    const out = findOutliers(list, DEFAULT_OUTLIER_CONFIG, now);
    expect(out.map((o) => o.targetId)).toEqual(["hit"]);
    expect(out[0].baseline).toBeGreaterThan(1000);
  });

  it("respecta minViews si lista de sarit; Pagina noua cere 2x minViews", () => {
    const base = Array.from({ length: 5 }, (_, i) => mk(`b${i}`, "p1", 100 + i, 100));
    expect(findOutliers([...base, mk("x", "p1", 10, 2500)], DEFAULT_OUTLIER_CONFIG, now)).toHaveLength(0);
    expect(findOutliers([...base, mk("x", "p1", 10, 3500)], DEFAULT_OUTLIER_CONFIG, now)).toHaveLength(1);
    expect(findOutliers([...base, mk("x", "p1", 10, 3500)], DEFAULT_OUTLIER_CONFIG, now, new Set(["x"]))).toHaveLength(0);
    expect(findOutliers([mk("n", "p2", 10, 5000)], DEFAULT_OUTLIER_CONFIG, now)).toHaveLength(0);
    expect(findOutliers([mk("n", "p2", 10, 7000)], DEFAULT_OUTLIER_CONFIG, now)).toHaveLength(1);
  });

  it("programeaza variatiile in zilele urmatoare si repostarea dupa 3 zile", () => {
    const t = boostTimes({ publishedAt: now - 24 * H }, DEFAULT_OUTLIER_CONFIG, now);
    expect(t.variations).toHaveLength(3);
    expect(t.variations[0]).toBeGreaterThan(now);
    expect(t.repost).toBe(now - 24 * H + 3 * 24 * H);
  });
});
