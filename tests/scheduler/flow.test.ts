import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-sched-"));
process.env.DATABASE_URL = "pglite://memory";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.STORAGE_DRIVER = "local";
process.env.MOCK_PUBLISH_DELAY_MS = "5";

describe("composer + scheduler + publicare mock", async () => {
  const { getDb, schema } = await import("@/server/db/client");
  const { createPage } = await import("@/server/services/pages");
  const { createEdit } = await import("@/server/services/edits");
  const posts = await import("@/server/services/posts");
  const { schedulerTick } = await import("@/server/scheduler/tick");
  const { claimNext } = await import("@/server/jobs/queue");
  const { runJob } = await import("@/server/jobs/runner");
  const { updateSchedulerRules } = await import("@/server/services/settings");
  const { eq } = await import("drizzle-orm");

  const db = getDb();
  const pageIds: string[] = [];
  let editId = "";

  async function drainPublish() {
    for (let j = (await claimNext(["publish"])); j; j = (await claimNext(["publish"]))) await runJob(j, () => {});
  }
  /** Simuleaza worker-ul de randare: marcheaza randarile ca gata, cu un fisier fals. */
  async function finishRenders() {
    fs.mkdirSync(path.join(tmp, "storage/renders"), { recursive: true });
    for (const r of (await db.select().from(schema.renders))) {
      if (r.status === "done") continue;
      const rel = `renders/${r.id}.mp4`;
      fs.writeFileSync(path.join(tmp, "storage", rel), "fake");
      await db.update(schema.renders).set({ status: "done", outputPath: rel }).where(eq(schema.renders.id, r.id));
    }
    await db.delete(schema.jobs).where(eq(schema.jobs.type, "render"));
  }

  beforeAll(async () => {
    const { runMigrations } = await import("@/server/db/client");
    await runMigrations();
    for (let i = 0; i < 12; i++) pageIds.push((await createPage({ name: `Page ${i}`, activeFrom: 0, activeTo: 1440, postsPerDay: 5, minGapMinutes: 30 })).id);
    await db.insert(schema.videos).values({ id: "vid_1", title: "Demo", sha256: "x", originalPath: "originals/x.mp4", status: "ready" });
    editId = (await createEdit("vid_1")).id;
    await updateSchedulerRules({ globalGapMinutes: 0 });
  });

  it("preview nu scrie nimic si da caption-uri unice", async () => {
    const p = (await posts.previewPost({ editId, pageIds: "all", caption: "{Wow|Omg|Look} {this|that} {works|rocks}", hashtags: ["gadget"] }));
    expect(p.slots).toHaveLength(12);
    expect(new Set(p.slots.map((s) => s.caption)).size).toBe(12);
    expect(p.slots.every((s) => s.render === "new")).toBe(true);
    expect((await db.select().from(schema.posts))).toHaveLength(0);
  });

  it("createPost pune randarile in coada si programeaza esalonat", async () => {
    const d = (await posts.createPost({ editId, pageIds: "all", caption: "{Wow|Omg} {this|that} {gadget|tool}", schedule: { mode: "auto" } }));
    expect(d.targets).toHaveLength(12);
    expect(d.targets.every((t) => t.target.renderId)).toBe(true);
    expect((await db.select().from(schema.renders))).toHaveLength(12);
    const times = d.targets.map((t) => t.target.scheduledAt!).sort((a, b) => a - b);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(12 * 60_000);
    // A doua postare refoloseste randarile proaspete existente.
    const d2 = (await posts.createPost({ editId, pageIds: [pageIds[0]], caption: "again", schedule: { mode: "draft" } }));
    expect(d2.targets[0].target.renderId).toBe(d.targets.find((t) => t.target.pageId === pageIds[0])!.target.renderId);
    expect(d2.post.status).toBe("draft");
  });

  it("scheduler-ul asteapta randarea, apoi publica pe rand prin mock", async () => {
    const all = (await posts.listPosts({ status: "scheduled" }))[0];
    const first = all.targets[0].target;
    await posts.publishTargetNow(first.id);
    let r = (await schedulerTick());
    expect(r.waiting).toBeGreaterThan(0);
    expect(r.dispatched).toBeNull();
    await finishRenders();
    r = (await schedulerTick());
    expect(r.dispatched).toBe(first.id);
    // O singura publicare odata.
    expect((await schedulerTick()).dispatched).toBeNull();
    await drainPublish();
    const t = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.id, first.id)).limit(1))[0]!;
    expect(t.status).toBe("published");
    expect(t.externalId).toMatch(/^mock_/);
    expect(t.publisher).toBe("mock");
    const log = fs.readFileSync(path.join(tmp, "storage/mock-published.jsonl"), "utf8");
    expect(log).toContain(t.externalId!);
  });

  it("programarile ratate se reesaloneaza in loc sa plece toate deodata", async () => {
    const now = Date.now();
    const rows = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.status, "scheduled")));
    for (const t of rows) await db.update(schema.postTargets).set({ scheduledAt: now - 5 * 3600_000 }).where(eq(schema.postTargets.id, t.id));
    const r = (await schedulerTick(now));
    expect(r.rescheduled).toBe(rows.length);
    const after = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.status, "scheduled")));
    expect(after.every((t) => t.scheduledAt! >= now)).toBe(true);
  });

  it("eroare retryable -> reprogramat cu backoff; anulare; reprogramare manuala cu avertismente", async () => {
    process.env.MOCK_PUBLISH_FAIL_RATE = "1";
    const t = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.status, "scheduled")).orderBy(schema.postTargets.createdAt).limit(1))[0]!;
    await posts.publishTargetNow(t.id);
    expect((await schedulerTick()).dispatched).toBe(t.id);
    await drainPublish();
    const after = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.id, t.id)).limit(1))[0]!;
    expect(after.status).toBe("scheduled");
    expect(after.error).toContain("Retrying automatically");
    expect(after.scheduledAt! - Date.now()).toBeGreaterThan(4 * 60_000);
    process.env.MOCK_PUBLISH_FAIL_RATE = "0";

    await posts.cancelTarget(after.id);
    expect((await db.select().from(schema.postTargets).where(eq(schema.postTargets.id, t.id)).limit(1))[0]!.status).toBe("canceled");

    const other = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.status, "scheduled")).orderBy(schema.postTargets.createdAt).limit(1))[0]!;
    const sibling = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.pageId, other.pageId))).find((x) => x.id !== other.id && x.status === "scheduled");
    const { warnings } = (await posts.rescheduleTarget(other.id, (sibling?.scheduledAt ?? Date.now()) + 60_000));
    if (sibling) expect(warnings.length).toBeGreaterThan(0);
  });

  it("editarea caption-ului regenereaza doar ce nu e publicat; cancelPost; calendar", async () => {
    const d = (await posts.listPosts({ status: "scheduled" }))[0];
    const published = d.targets.find((t) => t.target.status === "published")!;
    const upd = (await posts.updatePost(d.post.id, { caption: "New {a|b|c|d|e|f|g|h|i|j|k|l}" }));
    expect(upd.targets.find((t) => t.target.id === published.target.id)!.target.caption).toBe(published.target.caption);
    expect(upd.targets.filter((t) => t.target.status === "scheduled").every((t) => t.target.caption.startsWith("New "))).toBe(true);
    const cal = (await posts.calendar(Date.now() - 86400_000, Date.now() + 30 * 86400_000));
    expect(cal.length).toBeGreaterThan(5);
    const c = (await posts.cancelPost(d.post.id))!;
    expect(c.post.status).toBe("done"); // publicat + restul anulat
    expect(c.targets.filter((t) => t.target.status === "canceled").length).toBe(11);
  });

  it("draft -> programat cu schedulePost; suggestSlots; videoId creeaza edit", async () => {
    const draft = (await posts.listPosts({ status: "draft" }))[0];
    const s = (await posts.schedulePost(draft.post.id, { mode: "auto" }));
    expect(s.post.status).toBe("scheduled");
    expect((await posts.suggestSlots("all"))).toHaveLength(12);
    await db.insert(schema.videos).values({ id: "vid_2", title: "Fara edit", sha256: "y", originalPath: "originals/y.mp4", status: "ready" });
    const p = (await posts.createPost({ videoId: "vid_2", pageIds: pageIds.slice(0, 2), caption: "hi" }));
    expect(p.edit?.videoId).toBe("vid_2");
  });

  it("mod live: Pagina neconectata esueaza fara reincercari; Pagina conectata merge la Meta", async () => {
    const { setPublisherMode } = await import("@/server/services/settings");
    const { resolvePublisher, publisherMode } = await import("@/server/publish");
    await setPublisherMode("live");
    expect(await publisherMode()).toBe("live");
    const t = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.status, "scheduled")).orderBy(schema.postTargets.createdAt).limit(1))[0]!;
    await posts.publishTargetNow(t.id);
    expect((await schedulerTick()).dispatched).toBe(t.id);
    await drainPublish();
    const after = (await db.select().from(schema.postTargets).where(eq(schema.postTargets.id, t.id)).limit(1))[0]!;
    expect(after.status).toBe("failed");
    expect(after.error).toMatch(/not connected/);
    await db.update(schema.pages).set({ externalId: "123", accessTokenEnc: "x", tokenStatus: "ok" }).where(eq(schema.pages.id, pageIds[0]));
    const page = (await db.select().from(schema.pages).where(eq(schema.pages.id, pageIds[0])).limit(1))[0]!;
    expect((await resolvePublisher(page)).id).toBe("meta");
    await setPublisherMode("mock");
    expect((await resolvePublisher(page)).id).toBe("mock");
  });
});
