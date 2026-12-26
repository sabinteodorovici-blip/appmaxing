import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-ai-"));
process.env.DATABASE_URL = "pglite://memory";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.STORAGE_DRIVER = "local";

const DAY = 86_400_000;

describe("AI Influencer Repurpose & Autopilot", async () => {
  const { getDb, schema, runMigrations } = await import("@/server/db/client");
  const { createPage, updatePage, getPage, publicPage } = await import("@/server/services/pages");
  const { runAutopilot } = await import("@/server/services/autopilot");
  const { runOutlierBoost, updateOutlierConfig } = await import("@/server/services/outliers");
  const { cancelTarget } = await import("@/server/services/posts");
  const { updateSchedulerRules } = await import("@/server/services/settings");
  const ai = await import("@/server/services/ai-influencer");
  const { runAs } = await import("@/server/scope");
  const { and, eq } = await import("drizzle-orm");
  const db = getDb();
  const now = Date.now();
  let pageId = "";

  const reel = (externalId: string, title: string, daysAgo: number, views: number | null, page = pageId) =>
    db.insert(schema.pageReels).values({ pageId: page, externalId, title, views, publishedAt: now - daysAgo * DAY, updatedAt: now });
  const clip = (id: string, extra = {}) => db.insert(schema.videos).values({ id, ownerId: "adm", title: `Clip ${id}`, sha256: id, originalPath: `originals/${id}.mp4`, status: "ready", durationMs: 20_000, hasAudio: true, ...extra });
  const seen = (externalId: string, views7: number, days: number) => db.insert(schema.aiReposts).values({ pageId, externalId, views7, views7At: now - days * DAY });
  /** O citire proaspata a contului, ca in Meta. */
  const refresh = async (id: string) => void (await db.update(schema.pages).set({ statsAt: now, statsError: null }).where(eq(schema.pages.id, id)));
  const run = (r = refresh) => ai.runAiInfluencer({ now, pageId, refresh: r }).then((x) => x[0]);
  const item = async (id: string) => (await runAs("adm", () => ai.aiPlan(pageId, now))).items.find((i) => i.externalId === id)!;
  const targets = () => db.select().from(schema.postTargets).where(eq(schema.postTargets.pageId, pageId));

  beforeAll(async () => {
    await runMigrations();
    await updateSchedulerRules({ globalGapMinutes: 0 });
    for (const [id, role] of [["adm", "admin"], ["usr", "user"]] as const) await db.insert(schema.users).values({ id, email: `${id}@test.local`, name: id, passwordHash: "x", role });
    pageId = (await runAs("adm", () => createPage({ name: "Dede", platform: "facebook", activeFrom: 0, activeTo: 1440 }))).id;
  });

  it("doar adminul poate marca, vedea planul si schimba clipurile", async () => {
    const mine = (await runAs("usr", () => createPage({ name: "Member page", platform: "facebook" }))).id;
    const no = { status: 403 };
    await expect(runAs("usr", () => ai.updateAiPage(mine, { aiInfluencer: true }))).rejects.toMatchObject(no);
    await expect(runAs("usr", () => ai.aiPlan(mine))).rejects.toMatchObject(no);
    await expect(runAs("usr", () => ai.aiOverview())).rejects.toMatchObject(no);
    await expect(runAs("usr", () => ai.listSounds())).rejects.toMatchObject(no);
    await expect(runAs("usr", () => ai.updateClipKit("x", {}))).rejects.toMatchObject(no);
    await expect(runAs("usr", () => ai.updateAiItem(mine, "x", { action: "dismiss" }))).rejects.toMatchObject(no);
    expect(await runAs("usr", () => ai.freshAccounts(mine))).toEqual([]);
    // Ruta obisnuita a Paginii nu accepta marcajul, oricine ar trimite-o.
    await runAs("usr", () => updatePage(mine, { aiInfluencer: true, aiSettings: { autopilot: true } } as never));
    const p = (await getPage(mine))!;
    expect(p.aiInfluencer).toBe(false);
    expect(publicPage(p)).not.toHaveProperty("aiInfluencer");
    expect(publicPage(p)).not.toHaveProperty("aiSettings");
    // Nici adminul nu atinge contul altcuiva.
    await expect(runAs("adm", () => ai.updateAiPage(mine, { aiInfluencer: true }))).rejects.toMatchObject({ status: 404 });
  });

  it("marcarea nu porneste nimic si scoate contul din autopilotul de produse", async () => {
    await updatePage(pageId, { autopilot: true });
    const r = await runAs("adm", () => ai.updateAiPage(pageId, { aiInfluencer: true }));
    expect(r.settings).toMatchObject({ autopilot: false, minViews: 1000 });
    expect(r.settings.countFrom).toBeGreaterThanOrEqual(now);
    expect((await getPage(pageId))!.autopilot).toBe(false);
    await expect(updatePage(pageId, { autopilot: true })).rejects.toThrow(/its own autopilot/);
    expect(await runAutopilot({ pageId })).toHaveLength(0);
    expect(publicPage((await getPage(pageId))!).aiInfluencer).toBe(true);
  });

  it("reel-urile de dinainte de data aleasa nu conteaza; oprit = doar numara", async () => {
    await clip("v1");
    await reel("r1", "My friend, never boil your lentils", 8, 4000);
    await seen("r1", 3000, 2);
    await reel("low", "My friend, a story about bread", 9, 500);
    await reel("young", "My friend, winter needs this soup", 3, 2500);
    expect((await runAs("adm", () => ai.aiPlan(pageId, now))).items).toHaveLength(0);
    await runAs("adm", () => ai.updateAiPage(pageId, { countFrom: now - 30 * DAY }));
    expect((await item("low")).state).toBe("missed");
    expect(await item("young")).toMatchObject({ state: "waiting", verdict: "caught" });
    expect(await item("r1")).toMatchObject({ state: "blocked", verdict: "caught", video: null });
    await runAs("adm", () => ai.updateAiItem(pageId, "r1", { action: "link", videoId: "v1" }));
    expect((await item("r1")).state).toBe("held");
    await runAs("adm", () => ai.updateClipKit("v1", { text: "clean" }));
    expect((await item("r1")).state).toBe("ready");
    const r = await run();
    expect(r.scheduled).toBeNull();
    const [row] = await db.select().from(schema.aiReposts).where(and(eq(schema.aiReposts.pageId, pageId), eq(schema.aiReposts.externalId, "young")));
    expect(row.views7).toBe(2500);
    expect(await targets()).toHaveLength(0);
  });

  it("nu programeaza cand contul nu a putut fi citit", async () => {
    await runAs("adm", () => ai.updateAiPage(pageId, { autopilot: true }));
    const bad = await run(async (id) => void (await db.update(schema.pages).set({ statsAt: now, statsError: "Login expired" }).where(eq(schema.pages.id, id))));
    expect(bad.scheduled).toBeNull();
    expect(bad.note).toMatch(/Could not read/);
    expect((await run(async (id) => void (await db.update(schema.pages).set({ statsAt: now - 2 * 3600_000, statsError: null }).where(eq(schema.pages.id, id))))).scheduled).toBeNull();
    expect(await targets()).toHaveLength(0);
  });

  it("o reluare postata intre timp de altcineva opreste programarea", async () => {
    const r = await run(async (id) => {
      await reel("manual", "My friend, never boil your lentils!!", 0.1, 10);
      await refresh(id);
    });
    expect(r.scheduled).toBeNull();
    expect(await item("r1")).toMatchObject({ state: "repeated" });
    expect(await item("manual")).toMatchObject({ state: "repeated" });
    await db.delete(schema.pageReels).where(eq(schema.pageReels.externalId, "manual"));
  });

  it("programeaza o singura reluare, cu variatiile gratuite si fara hook-uri din pool", async () => {
    await db.insert(schema.assets).values({ id: "snd", ownerId: "adm", kind: "sound", name: "Oud", path: "assets/sounds/snd.mp3" });
    await clip("v1c");
    await runAs("adm", () => updatePage(pageId, { hookPool: ["Stolen hook"] }));
    // La termen, cu scris ars si fara varianta curata: asteapta, cu motivul, si nu programeaza nimic.
    await runAs("adm", () => ai.updateClipKit("v1", { text: "burned" }));
    expect(await item("r1")).toMatchObject({ state: "held", missing: "the same clip without the text, and its subtitles" });
    expect((await run()).scheduled).toBeNull();
    expect(await targets()).toHaveLength(0);
    await runAs("adm", () => ai.updateClipKit("v1", { cleanVideoId: "v1c", subtitles: "1\n00:00:01,000 --> 00:00:03,000\nMy friend.", info: ["Ready in 25 minutes"], caption: "New words\n#dede" }));
    await clip("v2", { aiKit: { text: "clean" } });
    await reel("r2", "My friend, the olive oil secret of grandma", 7.5, 1500);
    await db.update(schema.aiReposts).set({ videoId: "v2" }).where(eq(schema.aiReposts.externalId, "r2"));
    await run().then((r) => expect(r.scheduled?.externalId).toBe("r1"));
    const [t] = await targets();
    expect(t).toMatchObject({ status: "scheduled", caption: "New words\n#dede", ownerId: "adm" });
    const [render] = await db.select().from(schema.renders).where(eq(schema.renders.id, t.renderId!));
    expect(render.variantParams).toMatchObject({ mirror: true, ai: { originalVideoId: "v1", soundAssetId: "snd", montage: { maxPunch: 1.12 } } });
    expect(Object.values(render.variantParams.hookTexts)).toEqual(["Ready in 25 minutes"]);
    const [edit] = await db.select().from(schema.edits).where(eq(schema.edits.id, render.editId));
    expect(edit.videoId).toBe("v1c");
    expect(edit.hooks.map((h) => h.text)).toEqual(["Ready in 25 minutes"]);
    expect(await item("r1")).toMatchObject({ state: "scheduled" });
    // A doua rulare: una deja in asteptare, nu mai adauga.
    expect((await run()).scheduled).toBeNull();
    expect(await targets()).toHaveLength(1);
  });

  it("dublura aparuta dupa programare scoate reluarea din coada", async () => {
    await reel("late", "My friend, never boil your lentils", 0.05, 3);
    const r = await run();
    expect(r.canceled).toBe(1);
    expect((await targets()).filter((t) => t.status === "scheduled" && t.caption.startsWith("New words"))).toHaveLength(0);
    expect((await item("r1")).state).toBe("repeated");
    await db.delete(schema.pageReels).where(eq(schema.pageReels.externalId, "late"));
  });

  it("oprirea autopilotului anuleaza ce nu a plecat; anulat de mana = nu se mai face", async () => {
    await run();
    const live = async () => (await targets()).filter((t) => t.status === "scheduled");
    expect(await live()).toHaveLength(1);
    await runAs("adm", () => ai.updateAiPage(pageId, { autopilot: false }));
    expect(await live()).toHaveLength(0);
    expect((await item("r1")).state).toBe("ready");
    await runAs("adm", () => ai.updateAiPage(pageId, { autopilot: true }));
    await run();
    await cancelTarget((await live())[0].id);
    expect((await item("r1")).state).toBe("dismissed");
    expect((await run()).scheduled?.externalId).not.toBe("r1");
  });

  it("reluarea publicata nu devine candidata si nu se reia a doua oara", async () => {
    await runAs("adm", () => ai.updateAiPage(pageId, { autopilot: false }));
    await runAs("adm", () => ai.updateAiItem(pageId, "r1", { action: "restore" }));
    await runAs("adm", () => ai.updateAiPage(pageId, { autopilot: true }));
    const r = await run();
    expect(r.scheduled?.externalId).toBe("r1");
    await db.update(schema.postTargets).set({ status: "published", externalId: "r1x", publishedAt: now, publisher: "meta" }).where(eq(schema.postTargets.postId, r.scheduled!.postId));
    await reel("r1x", "New words", 0, 50);
    expect((await item("r1")).state).toBe("posted");
    expect(await item("r1x")).toBeUndefined();
    // Cel mult una pe zi.
    expect((await run()).scheduled).toBeNull();
  });

  it("proprietarul care nu mai e admin: nimic nu mai ruleaza", async () => {
    await db.update(schema.users).set({ role: "user" }).where(eq(schema.users.id, "adm"));
    expect(await run()).toBeUndefined();
    await db.update(schema.users).set({ role: "admin" }).where(eq(schema.users.id, "adm"));
  });

  it("split testul de produse nu atinge contul marcat", async () => {
    await updateOutlierConfig({ minViews: 1, multiplier: 1, minAgeHours: 0 });
    await db.update(schema.postTargets).set({ views: 1e6, publishedAt: now - 3600_000 }).where(eq(schema.postTargets.externalId, "r1x"));
    expect(JSON.stringify(await runOutlierBoost({ dryRun: true }))).not.toContain(pageId);
  });

  it("raspunsul la o idee cu credite se noteaza si nu porneste nimic", async () => {
    const jobs = await db.select().from(schema.jobs);
    await db.update(schema.pageReels).set({ views: 9000 }).where(eq(schema.pageReels.externalId, "young"));
    const i = await runAs("adm", () => ai.updateAiItem(pageId, "young", { action: "credit", key: "new-episode", answer: "approved" }));
    expect(i!.credits).toMatchObject([{ key: "new-episode", answer: "approved" }]);
    expect(await db.select().from(schema.jobs)).toHaveLength(jobs.length);
  });
});
