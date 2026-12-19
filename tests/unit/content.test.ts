import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateVariant, REPURPOSE_TRIM_STEPS_MS, PLACEHOLDER_HOOK } from "@/lib/variant";
import { defaultSpec } from "@/lib/template-schema";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-content-"));
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "pglite://memory";
process.env.STORAGE_DRIVER = "local";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.APPMAXING_DATA_DIR = tmp;

const spec = defaultSpec();
const hooks = [{ id: "h1", text: PLACEHOLDER_HOOK, variants: [], startMs: 0, endMs: 3000 }];

describe("repurposing", () => {
  const page = { id: "p1", variantSalt: "s", hookPool: [], allowMirror: false, repurpose: true };

  it("taie 0.2-1s la final si da alt rezultat la fiecare upload", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const v = generateVariant({ videoId: "v1", page, spec, hooks, nonce: `rnd_${i}` });
      expect(REPURPOSE_TRIM_STEPS_MS).toContain(v.trimEndMs);
      expect(v.trimStartMs).toBeLessThanOrEqual(250);
      expect(Math.abs(v.speed - 1)).toBeGreaterThanOrEqual(0.01 - 1e-9);
      expect(Math.abs(v.speed - 1)).toBeLessThanOrEqual(0.03 + 1e-9);
      expect(v.zoom).toBeGreaterThan(1);
      expect(v.repurposed).toBe(true);
      seen.add(JSON.stringify({ ...v, seed: "" }));
    }
    expect(seen.size).toBe(30);
  });

  it("fara repurposing ramane determinist (acelasi fisier pentru aceeasi Pagina)", () => {
    const off = { ...page, repurpose: false };
    const a = generateVariant({ videoId: "v1", page: off, spec, hooks, nonce: "a" });
    const b = generateVariant({ videoId: "v1", page: off, spec, hooks, nonce: "b" });
    expect(a).toEqual(b);
    expect(a.repurposed).toBeUndefined();
  });

  it("hook-ul vine din overlay-uri; cele fixate pe clip au prioritate", () => {
    const off = { ...page, repurpose: false };
    const acc = generateVariant({ videoId: "v1", page: off, spec, hooks, accountOverlays: ["Acc A", "Acc B"] });
    expect(["Acc A", "Acc B"]).toContain(acc.hookTexts.h1);
    const pinned = generateVariant({ videoId: "v1", page: off, spec, hooks, accountOverlays: ["Acc A"], contentOverlays: ["Pinned"] });
    expect(pinned.hookTexts.h1).toBe("Pinned");
    const none = generateVariant({ videoId: "v1", page: off, spec, hooks });
    expect(none.hookTexts.h1).toBe(PLACEHOLDER_HOOK);
  });
});

describe("continut pe workspace", async () => {
  const { getDb, schema, runMigrations } = await import("@/server/db/client");
  await runMigrations();
  const content = await import("@/server/services/content");
  const ws = await import("@/server/services/workspaces");
  const pagesSvc = await import("@/server/services/pages");
  const tpl = await import("@/server/services/templates");
  const edits = await import("@/server/services/edits");
  const renders = await import("@/server/services/renders");
  const posts = await import("@/server/services/posts");

  const w1 = await ws.createWorkspace({ name: "SleepPod" });
  const w2 = await ws.createWorkspace({ name: "CurtainLights" });
  const pA = await pagesSvc.createPage({ name: "Page A", workspaceId: w1.id });
  const pB = await pagesSvc.createPage({ name: "Page B", workspaceId: w1.id, repurpose: true });
  const pC = await pagesSvc.createPage({ name: "Page C", workspaceId: w2.id });
  await getDb().insert(schema.videos).values({ id: "vid_1", title: "1.mp4", sha256: "x1", originalPath: "originals/vid_1.mp4", status: "ready", durationMs: 8000 });

  it("pune clipuri in workspace si le aloca Paginilor", async () => {
    expect(await content.assignVideosToWorkspace(["vid_1"], w1.id)).toBe(1);
    expect(await content.assignContentToPages([pA.id, pB.id], ["vid_1"])).toBe(2);
    expect(await content.assignContentToPages([pA.id], ["vid_1"])).toBe(0); // deja legat
    const list = await content.pageContentList(pA.id);
    expect(list.map((c) => c.video.id)).toEqual(["vid_1"]);
    expect((await content.contentSummary(w1.id)).assigned).toBe(1);
  });

  it("overlay-urile de cont se filtreaza pe Pagina si workspace", async () => {
    await content.createOverlays({ workspaceId: w1.id, texts: ["For all pages"] });
    await content.createOverlays({ workspaceId: w1.id, texts: ["Only page B"], pageIds: [pB.id] });
    await content.createOverlays({ workspaceId: w2.id, texts: ["Other brand"] });
    const a = await content.overlaysFor(pA, "vid_1");
    expect(a.account.map((o) => o.text)).toEqual(["For all pages"]);
    const b = await content.overlaysFor(pB, "vid_1");
    expect(b.account.map((o) => o.text).sort()).toEqual(["For all pages", "Only page B"]);
    expect(b.content).toEqual([]);
  });

  it("randarea foloseste overlay-urile si numara folosirea", async () => {
    const e = await edits.createEdit("vid_1");
    const { renderIds } = await renders.enqueueRenders(e.id, [pA.id]);
    const r = await renders.getRender(renderIds[0]);
    expect(r!.variantParams.hookTexts.h1).toBe("For all pages");
    const [ov] = (await content.listOverlays({ workspaceId: w1.id, kind: "account" })).filter((o) => o.text === "For all pages");
    expect(ov.uses).toBe(1);
  });

  it("Pagina cu repurposing primeste randare noua la fiecare postare", async () => {
    const e = await edits.createEdit("vid_1");
    const one = await posts.createPost({ editId: e.id, pageIds: [pB.id], schedule: { mode: "draft" } });
    const two = await posts.createPost({ editId: e.id, pageIds: [pB.id], schedule: { mode: "draft" } });
    const r1 = one.targets[0].target.renderId;
    const r2 = two.targets[0].target.renderId;
    expect(r1).toBeTruthy();
    expect(r1).not.toBe(r2);
    const [a, b] = await Promise.all([renders.getRender(r1!), renders.getRender(r2!)]);
    expect(a!.variantParams.repurposed).toBe(true);
    expect(a!.variantParams.seed).not.toBe(b!.variantParams.seed);
  });

  it("descrierea se alege din workspace-ul Paginii cand postarea nu are text", async () => {
    await content.createDescriptions({ workspaceId: w1.id, texts: ["Sleep anywhere ✈️ link in bio"] });
    await content.createDescriptions({ workspaceId: w2.id, texts: ["Glow up your home ✨"] });
    const e = await edits.createEdit("vid_1");
    const post = await posts.createPost({ editId: e.id, pageIds: [pA.id, pC.id], schedule: { mode: "draft" } });
    const cap = Object.fromEntries(post.targets.map((t) => [t.target.pageId, t.target.caption]));
    expect(cap[pA.id]).toContain("Sleep anywhere");
    expect(cap[pC.id]).toContain("Glow up your home");
    const withText = await posts.createPost({ editId: e.id, pageIds: [pA.id], caption: "My own caption", schedule: { mode: "draft" } });
    expect(withText.targets[0].target.caption).toContain("My own caption");
    const [d] = await content.listDescriptions({ workspaceId: w1.id });
    expect(d.uses).toBe(1);
  });

  it("template-urile pot fi limitate la workspace-uri", async () => {
    const all = await tpl.listTemplates();
    const limited = all.find((t) => !t.isDefault)!;
    await tpl.updateTemplate(limited.id, { workspaceIds: [w2.id, "ws_inexistent"] });
    const t = (await tpl.getTemplate(limited.id))!;
    expect(t.workspaceIds).toEqual([w2.id]);
    expect(tpl.templateAllowed(t, w2.id)).toBe(true);
    expect(tpl.templateAllowed(t, w1.id)).toBe(false);
    // Editul cu template nepermis in workspace-ul Paginii: Pagina randeaza cu primul template permis acolo.
    const e = await edits.createEdit("vid_1", limited.id);
    const { renderIds } = await renders.enqueueRenders(e.id, [pA.id, pC.id]);
    const [ra, rc] = await Promise.all(renderIds.map((id) => renders.getRender(id)));
    expect(JSON.stringify(rc!.specSnapshot)).toBe(JSON.stringify(t.spec));
    expect(JSON.stringify(ra!.specSnapshot)).not.toBe(JSON.stringify(t.spec));
  });

  it("actualizarea partiala a Paginii nu reseteaza restul setarilor", async () => {
    await pagesSvc.updatePage(pA.id, { postsPerDay: 9, allowMirror: true });
    const p = await pagesSvc.updatePage(pA.id, { bio: "Hello" });
    expect(p!.postsPerDay).toBe(9);
    expect(p!.allowMirror).toBe(true);
    expect(p!.bio).toBe("Hello");
    // Paginile ascunse se vad in afara site-ului (worker / MCP) si se pot marca.
    const h = await pagesSvc.updatePage(pC.id, { hidden: true });
    expect(h!.hidden).toBe(true);
  });
});
