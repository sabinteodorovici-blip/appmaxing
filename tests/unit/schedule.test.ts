import { describe, expect, it } from "vitest";
import { planPost, checkSlot, type PageRules } from "@/lib/schedule";
import { localDayKey, minuteOfDay, zonedTime, localParts } from "@/lib/timezone";
import { buildCaptions, spin, spinCount, parseTags } from "@/lib/caption-variant";
import { prng } from "@/lib/variant";

const mk = (i: number, over: Partial<PageRules> = {}): PageRules => ({
  id: `p${i}`, postsPerDay: 3, minGapMinutes: 150, activeFrom: 8 * 60, activeTo: 22 * 60, timezone: "Europe/Bucharest", ...over,
});
const start = zonedTime(2026, 12, 21, 10 * 60, "Europe/Bucharest");

describe("timezone", () => {
  it("zonedTime e inversul lui localParts, si peste ora de vara", () => {
    for (const tz of ["Europe/Bucharest", "America/New_York", "UTC", "Australia/Sydney"]) {
      for (const [y, m, d] of [[2026, 3, 29], [2026, 10, 25], [2026, 7, 1]]) {
        const ts = zonedTime(y, m, d, 14 * 60 + 30, tz);
        const p = localParts(ts, tz);
        expect([p.year, p.month, p.day, p.hour, p.minute]).toEqual([y, m, d, 14, 30]);
      }
    }
  });
});

describe("planificator anti-spam", () => {
  const pages = Array.from({ length: 25 }, (_, i) => mk(i));

  it("25 de Pagini: toate in ore active, pauza globala, nicio ora rotunda", () => {
    const slots = planPost({ pages, existing: [], startAt: start, seed: "s1" });
    expect(slots).toHaveLength(25);
    expect(new Set(slots.map((s) => s.pageId)).size).toBe(25);
    const sorted = slots.map((s) => s.at).sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(6 * 60_000);
    for (const s of slots) {
      const m = minuteOfDay(s.at, "Europe/Bucharest");
      expect(m).toBeGreaterThanOrEqual(480);
      expect(m).toBeLessThan(1320);
    }
    expect(slots.some((s) => s.at % 60_000 !== 0)).toBe(true);
  });

  it("e determinist pe seed si diferit intre seed-uri", () => {
    const a = planPost({ pages, existing: [], startAt: start, seed: "x" });
    const b = planPost({ pages, existing: [], startAt: start, seed: "x" });
    const c = planPost({ pages, existing: [], startAt: start, seed: "y" });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("respecta limita pe zi si pauza minima a Paginii", () => {
    const page = mk(1, { postsPerDay: 2, minGapMinutes: 180 });
    const existing: Array<{ pageId: string; at: number }> = [];
    for (let i = 0; i < 10; i++) {
      const [s] = planPost({ pages: [page], existing, startAt: start, seed: `k${i}` });
      existing.push(s);
    }
    const perDay = new Map<string, number>();
    existing.forEach((s) => perDay.set(localDayKey(s.at, page.timezone), (perDay.get(localDayKey(s.at, page.timezone)) ?? 0) + 1));
    for (const n of perDay.values()) expect(n).toBeLessThanOrEqual(2);
    const sorted = existing.map((s) => s.at).sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(180 * 60_000);
  });

  it("muta in fereastra activa si respecta fusul orar al Paginii", () => {
    const ny = mk(1, { timezone: "America/New_York", activeFrom: 9 * 60, activeTo: 11 * 60 });
    const [s] = planPost({ pages: [ny], existing: [], startAt: zonedTime(2026, 12, 21, 23 * 60, "America/New_York"), seed: "tz" });
    const m = minuteOfDay(s.at, "America/New_York");
    expect(m).toBeGreaterThanOrEqual(540);
    expect(m).toBeLessThan(660);
    expect(localDayKey(s.at, "America/New_York")).toBe("2026-12-22");
  });

  it("checkSlot semnaleaza incalcarile", () => {
    const p = mk(1, { postsPerDay: 1 });
    const night = zonedTime(2026, 12, 21, 3 * 60, "Europe/Bucharest");
    expect(checkSlot(p, night, [])).toContain("outside the Page's active hours");
    const w = checkSlot(p, start, [{ pageId: "p1", at: start + 10 * 60_000 }]);
    expect(w.length).toBeGreaterThanOrEqual(2);
    expect(checkSlot(p, start, [])).toEqual([]);
  });
});

describe("caption unic", () => {
  it("spintax imbricat si numarare variante", () => {
    const t = "{Hi|Hey} {there|{my|dear} friend}!";
    expect(spinCount(t)).toBe(2 * 2 * 2);
    const r = prng(1);
    for (let i = 0; i < 20; i++) expect(spin(t, r)).toMatch(/^(Hi|Hey) (there|my friend|dear friend)!$/);
    expect(spin("pret {fix}", r)).toBe("pret {fix}");
  });

  it("caption-uri distincte pe Pagini si {{page}}", () => {
    const pages = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `Page ${i}`, hashtags: i % 2 ? ["#deals"] : [] }));
    const caps = buildCaptions({ template: "{This|That} {gadget|tool} {rocks|is insane} on {{page}}", hashtags: parseTags("#gadget, tech #fyp"), pages, seed: "post1" });
    expect(new Set(Object.values(caps)).size).toBe(10);
    expect(caps.p3).toContain("Page 3");
    expect(caps.p3).toContain("#deals");
    expect(caps.p2).not.toContain("#deals");
  });

  it("parseTags normalizeaza", () => {
    expect(parseTags("gadget, #tech ##fyp tech")).toEqual(["#gadget", "#tech", "#fyp"]);
  });
});

describe("incalzire Pagina noua", async () => {
  const { planPost, dailyLimit, warmupDay, WARMUP_RAMP } = await import("@/lib/schedule");
  const { localDayKey } = await import("@/lib/timezone");
  const start = Date.UTC(2027, 0, 4, 6, 0); // 08:00 Bucuresti
  const page = { id: "p", postsPerDay: 4, minGapMinutes: 60, activeFrom: 480, activeTo: 1320, timezone: "Europe/Bucharest", warmupFrom: start };

  it("rampa 1, 2, 3, 3, 3, 3, apoi postsPerDay", () => {
    const perDay = Array.from({ length: 9 }, (_, d) => dailyLimit(page, start + d * 86_400_000));
    expect(perDay).toEqual([1, 2, 3, 3, 3, 3, 4, 4, 4]);
    expect(warmupDay(page, start + 6 * 86_400_000)).toBeNull();
    expect(dailyLimit({ ...page, warmupFrom: null }, start)).toBe(4);
    expect(dailyLimit({ ...page, postsPerDay: 2 }, start + 3 * 86_400_000)).toBe(2);
    expect(WARMUP_RAMP.length).toBe(6);
  });

  it("planificatorul respecta rampa", () => {
    const existing: { pageId: string; at: number }[] = [];
    for (let i = 0; i < 16; i++) existing.push(...planPost({ pages: [page], existing, startAt: start, seed: `w${i}` }));
    const counts = new Map<string, number>();
    for (const s of existing) counts.set(localDayKey(s.at, page.timezone), (counts.get(localDayKey(s.at, page.timezone)) ?? 0) + 1);
    expect([...counts.values()].slice(0, 7)).toEqual([1, 2, 3, 3, 3, 3, 1]);
  });
});
