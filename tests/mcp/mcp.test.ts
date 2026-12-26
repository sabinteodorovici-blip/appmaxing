import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-mcp-"));
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "pglite://memory";
process.env.STORAGE_DRIVER = "local";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.APPMAXING_DATA_DIR = tmp;

function makeClip(file: string, seconds = 3) {
  execFileSync("ffmpeg", [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `testsrc2=size=720x1280:rate=30:duration=${seconds}`,
    "-f", "lavfi", "-i", `sine=frequency=330:duration=${seconds}`,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file,
  ]);
}

type TextResult = { isError?: boolean; content: Array<{ type: string; text: string }> };

describe("server MCP", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const { createAppMaxingMcp } = await import("@/server/mcp/server");
  const { claimNext } = await import("@/server/jobs/queue");
  const { runJob } = await import("@/server/jobs/runner");
  const { upsertTranscript } = await import("@/server/services/transcripts");
  const { createPage } = await import("@/server/services/pages");
  const { seedTemplates } = await import("@/server/services/templates");

  const client = new Client({ name: "test", version: "1" });

  async function drain(types?: Array<"ingest" | "transcribe" | "render">) {
    for (let job = (await claimNext(types)); job; job = (await claimNext(types))) await runJob(job, () => {});
  }
  async function call<T = unknown>(name: string, args: Record<string, unknown> = {}) {
    const r = (await client.callTool({ name, arguments: args })) as TextResult;
    if (r.isError) throw new Error(r.content[0].text);
    return JSON.parse(r.content[0].text) as T;
  }
  async function callRaw(name: string, args: Record<string, unknown> = {}) {
    return (await client.callTool({ name, arguments: args })) as TextResult;
  }

  beforeAll(async () => {
    const { runMigrations } = await import("@/server/db/client");
    await runMigrations();
    await seedTemplates();
    await createPage({ name: "Gadget Daily" });
    await createPage({ name: "Home Finds", platform: "facebook" });
    const server = createAppMaxingMcp({ allowLocalPaths: true, publicUrl: "http://localhost:3000" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
  });

  it("expune toate tool-urile", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const n of ["find_or_create_product", "import_video", "create_edit", "preview_variants", "render", "wait_for", "schedule_post", "produce_video", "correct_transcript"]) {
      expect(names).toContain(n);
    }
  });

  it("AI Influencer: marcheaza un cont, arata planul si nu porneste nimic", async () => {
    const pages = await call<Array<{ id: string; name: string; aiInfluencer?: boolean }>>("list_pages");
    const id = pages.find((p) => p.name === "Home Finds")!.id;
    expect(pages.some((p) => p.aiInfluencer)).toBe(false);
    const r = await call<{ aiInfluencer: boolean; settings: { autopilot: boolean; minViews: number; countFrom: number } }>("set_ai_influencer", { pageId: id, aiInfluencer: true, minViews: 2000, countFrom: "2026-12-26T00:00:00Z" });
    expect(r).toMatchObject({ aiInfluencer: true, settings: { autopilot: false, minViews: 2000, countFrom: Date.UTC(2026, 11, 26) } });
    expect((await call<Array<{ id: string; aiInfluencer?: boolean }>>("list_pages")).find((p) => p.id === id)!.aiInfluencer).toBe(true);
    expect(await call("ai_influencer_plan", { pageId: id })).toMatchObject({ items: [], sounds: [], voices: [] });
    await call("set_ai_influencer", { pageId: id, aiInfluencer: false });
    expect((await call<Array<{ aiInfluencer?: boolean }>>("list_pages")).some((p) => p.aiInfluencer)).toBe(false);
  });

  let productId = "";
  let videoId = "";
  let editId = "";

  it("creeaza produsul o singura data, cu unghiuri de vanzare", async () => {
    const a = await call<{ created: boolean; product: { id: string } }>("find_or_create_product", {
      name: "LED Car Lamp", category: "Auto", price: 24.9, angles: ["Your car at night will never look the same", "This $20 lamp fixed my night drives"], tags: ["#Gadget", "Car Stuff"],
    });
    expect(a.created).toBe(true);
    const b = await call<{ created: boolean; product: { id: string; tags: string[] } }>("find_or_create_product", { name: "led car lamp" });
    expect(b.created).toBe(false);
    expect(b.product.id).toBe(a.product.id);
    expect(b.product.tags).toEqual(["gadget", "car-stuff"]);
    productId = a.product.id;
  });

  it("importa un video dintr-o cale locala, legat de produs", async () => {
    const clip = path.join(tmp, "higgs.mp4");
    makeClip(clip);
    const r = await call<{ duplicate: boolean; video: { id: string; productId: string; status: string } }>("import_video", { path: clip, productName: "LED Car Lamp", tags: ["hf"] });
    expect(r.duplicate).toBe(false);
    expect(r.video.productId).toBe(productId);
    videoId = r.video.id;
    await drain(["ingest"]);
    const w = await call<{ allDone: boolean; videos: Array<{ status: string }> }>("wait_for", { videoIds: [videoId], timeoutSec: 2 });
    expect(w.allDone).toBe(true);
    expect(w.videos[0].status).toBe("ready");
    // Fisierul sursa nu e mutat sau sters (se copiaza).
    expect(fs.existsSync(clip)).toBe(true);
  });

  it("editul implicit foloseste unghiurile produsului ca hook-uri", async () => {
    await upsertTranscript(videoId, { model: "test", language: "en", words: "this lamp is amazing for night driving".split(" ").map((t, i) => ({ text: t, start: i * 300, end: i * 300 + 250 })) });
    const e = await call<{ id: string; hooks: Array<{ text: string; variants: string[] }> }>("create_edit", { videoId, captionHighlight: "#FFD60A" });
    expect(e.hooks[0].text).toBe("Your car at night will never look the same");
    expect(e.hooks[0].variants).toEqual(["This $20 lamp fixed my night drives"]);
    editId = e.id;
    const u = await call<{ hooks: Array<{ text: string }>; style: { captionHighlight: string; captions: boolean } }>("update_edit", {
      editId, hooks: [{ text: "Night drives just got better", variants: ["You need this in your car", "Wait for it"] }],
    });
    expect(u.hooks[0].text).toBe("Night drives just got better");
    expect(u.style.captionHighlight).toBe("#FFD60A");
    expect(u.style.captions).toBe(true);
  });

  it("corecteaza cuvinte in transcript", async () => {
    const r = await call<{ changed: number }>("correct_transcript", { videoId, replacements: [{ from: "lamp", to: "LUMA" }] });
    expect(r.changed).toBe(1);
    const t = await call<{ text: string; edited: boolean }>("get_transcript", { videoId });
    expect(t.edited).toBe(true);
    expect(t.text).toContain("LUMA");
  });

  it("previzualizeaza variante diferite per Pagina si randeaza", async () => {
    const v = await call<Array<{ pageName: string; hooks: Record<string, string>; zoom: number }>>("preview_variants", { editId });
    expect(v.length).toBe(2);
    expect(v[0].zoom === v[1].zoom && v[0].hooks.h1 === v[1].hooks.h1).toBe(false);
    const r = await call<{ batchId: string; renderIds: string[] }>("render", { editId, target: "all" });
    expect(r.renderIds.length).toBe(2);
    await drain(["render"]);
    const w = await call<{ allDone: boolean; renders: Array<{ status: string; fileUrl: string; filePath: string }> }>("wait_for", { batchId: r.batchId, timeoutSec: 2 });
    expect(w.allDone).toBe(true);
    for (const x of w.renders) {
      expect(x.status).toBe("done");
      expect(x.fileUrl).toMatch(/^http:\/\/localhost:3000\/api\/files\/renders\//);
      expect(fs.existsSync(x.filePath)).toBe(true);
    }
  });

  it("produsul arata videourile, editurile si randarile", async () => {
    const p = await call<{ videoCount: number; editCount: number; renderCount: number; videos: unknown[] }>("get_product", { productId });
    expect([p.videoCount, p.editCount, p.renderCount]).toEqual([1, 1, 2]);
    const list = await call<Array<{ id: string }>>("list_products", { category: "Auto" });
    expect(list.map((x) => x.id)).toEqual([productId]);
  });

  it("duplicatele sunt recunoscute si legate de produs", async () => {
    const clip = path.join(tmp, "higgs.mp4");
    const r = await call<{ duplicate: boolean; video: { id: string } }>("import_video", { path: clip });
    expect(r.duplicate).toBe(true);
    expect(r.video.id).toBe(videoId);
  });

  it("previzualizeaza si programeaza postarea pe toate Paginile, esalonat", async () => {
    const args = { editId, pageIds: "all", caption: "Night drives {just got|are now} better on {{page}}", hashtags: ["#cargadgets"], schedule: { mode: "auto", startAt: new Date(Date.now() + 86400_000).toISOString() }, seed: "s1" };
    const prev = await call<{ slots: Array<{ pageId: string; at: number; caption: string }> }>("preview_post", args);
    expect(prev.slots.length).toBe(2);
    expect(prev.slots[0].at).not.toBe(prev.slots[1].at);
    const post = await call<{ id: string; status: string; targets: Array<{ pageId: string; scheduledAt: number; caption: string; status: string }> }>("schedule_post", args);
    expect(post.status).toBe("scheduled");
    expect(post.id).toBeTruthy();
    const byPage = Object.fromEntries(prev.slots.map((x) => [x.pageId, x.at]));
    for (const t of post.targets) expect(t.scheduledAt).toBe(byPage[t.pageId]);
    const list = await call<Array<{ id: string }>>("list_posts", {});
    expect(list.map((x) => x.id)).toContain(post.id);
  });

  it("erorile ajung ca isError, nu ca exceptii", async () => {
    const r = await callRaw("get_product", { productId: "prd_nu_exista" });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toContain("Produs inexistent");
  });
});
