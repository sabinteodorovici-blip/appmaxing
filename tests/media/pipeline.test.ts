import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-test-"));
// Postgres in memorie (PGlite), aceleasi migrari ca pe Supabase.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "pglite://memory";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.STORAGE_DRIVER = "local";

function makeClip(file: string, w: number, h: number, seconds: number, audio = true) {
  const args = ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=30:duration=${seconds}`];
  if (audio) args.push("-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`);
  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", ...(audio ? ["-c:a", "aac", "-shortest"] : []), file);
  execFileSync("ffmpeg", args);
}

describe("pipeline complet (ffmpeg real)", async () => {
  const { importVideoFile, getVideo } = await import("@/server/services/videos");
  const { claimNext } = await import("@/server/jobs/queue");
  const { runJob } = await import("@/server/jobs/runner");
  const { upsertTranscript } = await import("@/server/services/transcripts");
  const { createEdit, updateEdit } = await import("@/server/services/edits");
  const { createPage } = await import("@/server/services/pages");
  const { enqueueRenders, getRender } = await import("@/server/services/renders");
  const { importLogo } = await import("@/server/services/assets");
  const { probe } = await import("@/server/media/ffprobe");
  const { fromStorageRel } = await import("@/server/config");
  const { runMigrations, closeDb } = await import("@/server/db/client");

  async function drain(types?: Array<"ingest" | "transcribe" | "render">) {
    for (let job = await claimNext(types); job; job = await claimNext(types)) await runJob(job, () => {});
  }

  let videoId = "";
  let logoId = "";

  afterAll(async () => {
    await closeDb();
  });

  beforeAll(async () => {
    await runMigrations();
    const clip = path.join(tmp, "landscape.mp4");
    makeClip(clip, 1920, 1080, 6);
    const { video } = await importVideoFile({ tmpPath: clip, filename: "Produs demo.mp4" });
    videoId = video.id;
    await drain(["ingest"]);
    const logoPng = path.join(tmp, "logo.png");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0xB8FF3C:s=400x160,format=rgba", "-frames:v", "1", logoPng]);
    logoId = (await importLogo(logoPng, "logo.png")).id;
  });

  it("ingest: probe, thumbnail, proxy, audio", async () => {
    const v = (await getVideo(videoId))!;
    expect(v.status).toBe("ready");
    expect(v.width).toBe(1920);
    expect(v.hasAudio).toBe(true);
    for (const p of [v.thumbPath, v.proxyPath, v.audioPath]) expect(fs.existsSync(fromStorageRel(p!))).toBe(true);
  });

  it("duplicatele sunt oprite dupa sha256", async () => {
    const again = path.join(tmp, "again.mp4");
    fs.copyFileSync(fromStorageRel((await getVideo(videoId))!.originalPath), again);
    const r = await importVideoFile({ tmpPath: again, filename: "again.mp4" });
    expect(r.duplicate).toBe(true);
  });

  it("randeaza master + variante per Pagina, 1080x1920, cu hook, subtitrari si logo", async () => {
    await upsertTranscript(videoId, {
      model: "test",
      language: "en",
      words: "This product changed my morning routine completely".split(" ").map((t, i) => ({ text: t, start: i * 600, end: i * 600 + 500 })),
    });
    const edit = await createEdit(videoId);
    await updateEdit(edit.id, {
      overrides: { logo: { enabled: true, assetId: logoId, corner: "tr" }, crop: { mode: "center" } },
      hooks: [{ id: "h1", text: "You need this: really", variants: ["Stop scrolling"], startMs: 0, endMs: 2500 }],
      trimStartMs: 500,
    });
    await createPage({ name: "Pagina A", hookPool: ["Pool hook A"] });
    await createPage({ name: "Pagina B", platform: "instagram" });
    await enqueueRenders(edit.id, null);
    const { renderIds } = await enqueueRenders(edit.id, "all");
    await drain(["render"]);
    const all = [...renderIds];
    const sizes = new Set<number>();
    for (const id of all) {
      const r = (await getRender(id))!;
      expect(r.error).toBeNull();
      expect(r.status).toBe("done");
      const out = fromStorageRel(r.outputPath!);
      const info = await probe(out);
      expect(info.width).toBe(1080);
      expect(info.height).toBe(1920);
      expect(info.hasAudio).toBe(true);
      expect(Math.abs(info.durationMs - r.durationMs!)).toBeLessThan(150);
      sizes.add(fs.statSync(out).size);
    }
    expect(sizes.size).toBe(all.length);
  });

  it("blur-pad pe video fara sunet adauga pista audio linistita", async () => {
    const clip = path.join(tmp, "mute.mp4");
    makeClip(clip, 1280, 720, 3, false);
    const { video } = await importVideoFile({ tmpPath: clip, filename: "mute.mp4" });
    await drain(["ingest"]);
    const edit = await createEdit(video.id);
    await updateEdit(edit.id, { overrides: { crop: { mode: "blurpad" } } });
    const { renderIds } = await enqueueRenders(edit.id, null);
    await drain(["render"]);
    const r = (await getRender(renderIds[0]))!;
    expect(r.error).toBeNull();
    const info = await probe(fromStorageRel(r.outputPath!));
    expect([info.width, info.height, info.hasAudio]).toEqual([1080, 1920, true]);
    fs.copyFileSync(fromStorageRel(r.outputPath!), path.join(os.tmpdir(), "appmaxing-blurpad.mp4"));
  });

  it("lista si filtrele bibliotecii functioneaza", async () => {
    const { listVideos } = await import("@/server/services/videos");
    const { listProducts } = await import("@/server/services/products");
    const { updateVideo } = await import("@/server/services/videos");
    const all = await listVideos();
    expect(all.length).toBe(2);
    expect(all.find((v) => v.id === videoId)!.renderCount).toBeGreaterThan(0);
    expect(all.find((v) => v.id === videoId)!.hasTranscript).toBe(true);
    expect((await listVideos({ status: "transcribed" })).map((v) => v.id)).toEqual([videoId]);
    expect((await listVideos({ status: "untranscribed" })).length).toBe(1);
    expect((await listVideos({ status: "edited" })).length).toBe(2);
    expect((await listVideos({ q: "produs" })).length).toBe(1);
    await updateVideo(videoId, { tags: ["skincare", "promo"] });
    expect((await listVideos({ tag: "promo" })).map((v) => v.id)).toEqual([videoId]);
    expect((await listVideos({ tag: "prom" })).length).toBe(0);
    expect((await listVideos({ q: "skin" })).length).toBe(1);
    expect(await listProducts()).toEqual([]);
  });

  it("pastreaza un exemplu pentru inspectie vizuala", () => {
    const outDir = path.join(os.tmpdir(), "appmaxing-samples");
    fs.mkdirSync(outDir, { recursive: true });
    const dir = path.join(process.env.APPMAXING_STORAGE!, "renders");
    for (const f of fs.readdirSync(dir)) fs.copyFileSync(path.join(dir, f), path.join(outDir, f));
    expect(fs.readdirSync(outDir).length).toBeGreaterThan(0);
  });
});
