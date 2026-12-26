import { describe, expect, it } from "vitest";
import { aiSettings, clipKit, creditIdeas, cutTime, DAY_MS, judge, mapCues, montageDuration, parseSrt, planMontage, planVariation, sameCaption, toSrt } from "@/lib/ai-influencer";

const T = Date.UTC(2026, 11, 26);
const base = { publishedAt: T, views: null, views7: null, views7At: null, minViews: 1000 };

describe("AI Influencer: a prins clipul?", () => {
  it("in primele 7 zile asteapta sau a prins deja", () => {
    expect(judge({ ...base, views: 900, views7: 900, views7At: T + DAY_MS, now: T + DAY_MS })).toBe("waiting");
    expect(judge({ ...base, views: 1000, views7: 1000, views7At: T + DAY_MS, now: T + DAY_MS })).toBe("caught");
  });
  it("sub prag dupa ziua 7 = nu a prins", () => {
    expect(judge({ ...base, views: 999, views7: 990, views7At: T + 6 * DAY_MS, now: T + 7 * DAY_MS })).toBe("missed");
  });
  it("peste prag, dar citit abia dupa fereastra = nu se confirma singur", () => {
    expect(judge({ ...base, views: 5000, views7: 400, views7At: T + 3 * DAY_MS, now: T + 20 * DAY_MS })).toBe("unverified");
  });
});

describe("AI Influencer: montaj si subtitrari", () => {
  const silences = [{ startMs: 6000, endMs: 7500 }, { startMs: 19_000, endMs: 20_000 }];
  const segs = planMontage({ durationMs: 20_000, silences, seed: "x", maxPunch: 1.12 });
  it("scoate doar din pauze si pastreaza restul", () => {
    const lost: number[][] = [];
    for (let i = 1; i < segs.length; i++) if (segs[i].startMs > segs[i - 1].endMs + 1) lost.push([segs[i - 1].endMs, segs[i].startMs]);
    expect(lost).toHaveLength(1);
    expect(lost[0][0]).toBeGreaterThanOrEqual(6000);
    expect(lost[0][1]).toBeLessThanOrEqual(7500);
    expect(segs[0].startMs).toBe(0);
    expect(montageDuration(segs)).toBeGreaterThan(20_000 * 0.88 - 50);
    expect(new Set(segs.map((s) => s.zoom)).size).toBeGreaterThan(1);
  });
  it("o pauza prea lunga se scurteaza, nu ramane intreaga", () => {
    const d = montageDuration(planMontage({ durationMs: 12_000, silences: [{ startMs: 4000, endMs: 9000 }], seed: "x", maxPunch: 1.1 }));
    expect(d).toBeGreaterThan(10_500);
    expect(d).toBeLessThan(10_650);
  });
  it("subtitrarile urmeaza taieturile", () => {
    const [c] = mapCues([{ startMs: 10_000, endMs: 12_000, text: "Hello" }], { trimStartMs: 0, trimEndMs: 20_000, speed: 1, segments: segs });
    const removed = 20_000 - montageDuration(segs);
    expect(Math.abs(c.startMs - (10_000 - removed))).toBeLessThan(40);
    expect(cutTime(99_999, segs)).toBeCloseTo(montageDuration(segs), -1);
  });
  it("SRT: dus-intors, iar textul fara timpi e refuzat", () => {
    const cues = parseSrt("1\n00:00:00,500 --> 00:00:02,000\nMy friend,\nlisten.\n\n2\n00:01:02,000 --> 00:01:03,250\nEat.");
    expect(cues).toEqual([{ startMs: 500, endMs: 2000, text: "My friend, listen." }, { startMs: 62_000, endMs: 63_250, text: "Eat." }]);
    expect(parseSrt(toSrt(cues))).toEqual(cues);
    expect(() => parseSrt("My friend, listen.")).toThrow(/No subtitles/);
    expect(parseSrt("")).toEqual([]);
  });
});

describe("AI Influencer: ce variatii gratuite se pot face", () => {
  const video = { id: "v", status: "ready", durationMs: 30_000, hasAudio: true };
  const clean = { ...video, id: "c" };
  const plan = (kit: Parameters<typeof clipKit>[0], c: typeof clean | null = null, s = {}) => planVariation({ video, clean: c, kit: clipKit(kit), settings: aiSettings(s), sounds: ["s1"], voices: ["vo"], seed: "r" });
  it("oglindeste doar cand scrisul nu iese pe dos", () => {
    expect(plan({}).mirror).toBe(false);
    expect(plan({}).missing).toMatch(/say if/);
    expect(plan({ text: "burned" }).missing).toMatch(/without the text, and its subtitles/);
    expect(plan({ text: "clean" }).missing).toBeNull();
    expect(plan({ text: "burned" }, null, { mirror: false }).missing).toBeNull();
    expect(plan({ text: "clean" })).toMatchObject({ mirror: true, useClean: false });
    expect(plan({ text: "burned" }).steps[0].note).toMatch(/no clean version/);
    expect(plan({ text: "burned", cleanVideoId: "c" }, clean).steps[0].note).toMatch(/add the subtitles/);
    const ok = plan({ text: "burned", cleanVideoId: "c", subtitles: [{ startMs: 0, endMs: 900, text: "Hi" }] }, clean);
    expect(ok).toMatchObject({ mirror: true, useClean: true });
    expect(ok.recipe).toMatchObject({ originalVideoId: "v", subtitles: [{ text: "Hi" }] });
    expect(plan({ text: "burned", cleanVideoId: "c", subtitles: [] }, { ...clean, durationMs: 40_000 }).mirror).toBe(false);
  });
  it("vocea ramane, iar fundalul vechi dispare doar cu piesa de voce", () => {
    expect(plan({}).steps[3].note).toMatch(/old background stays/);
    expect(plan({ voiceAssetId: "vo" }).recipe.voiceAssetId).toBe("vo");
  });
  it("tot oprit = nicio variatie", () => {
    expect(plan({ text: "clean", info: ["x"] }, null, { mirror: false, montage: false, info: false, sound: false }).steps.some((s) => s.on)).toBe(false);
  });
  it("ideile cu credite sunt doar text, pe clipuri care au prins", () => {
    const kit = clipKit({ text: "burned" });
    expect(creditIdeas({ verdict: "missed", views: 9e6, minViews: 1, kit, answers: {} })).toEqual([]);
    expect(creditIdeas({ verdict: "caught", views: 6000, minViews: 1000, kit, answers: { "new-episode": "declined" } }).map((c) => [c.key, c.answer])).toEqual([["clean-version", null], ["new-episode", "declined"]]);
  });
  it("recunoaste acelasi clip dupa descriere", () => {
    expect(sameCaption("My friend, never boil lentils! 🍲\nmore", "my friend never boil lentils")).toBe(true);
    expect(sameCaption("My friend, never boil lentils", "My friend, this bread saved winter")).toBe(false);
    expect(sameCaption("Eat", "Eat")).toBe(false);
  });
});
