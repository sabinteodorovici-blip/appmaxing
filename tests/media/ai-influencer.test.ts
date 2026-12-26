import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-ai-media-"));
process.env.DATABASE_URL = "pglite://memory";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.STORAGE_DRIVER = "local";

const ff = (...a: string[]) => execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...a]);
/** Stanga rosu, dreapta albastru; "vocea" e un ton de 440 Hz cu o pauza intre 5 si 7 secunde. */
function clip(file: string, tone: number, bar: string) {
  ff("-f", "lavfi", "-i", "color=red:s=360x1280:r=30:d=12", "-f", "lavfi", "-i", "color=blue:s=360x1280:r=30:d=12",
    "-f", "lavfi", "-i", `sine=frequency=${tone}:duration=12`,
    "-filter_complex", `[0][1]hstack,drawbox=x=0:y=1000:w=iw:h=60:color=${bar}:t=fill[v];[2]volume='if(between(t,5,7),0,0.8)':eval=frame[a]`,
    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", file);
}
function pixel(file: string, at: number, x: number, y: number) {
  return [...execFileSync("ffmpeg", ["-loglevel", "error", "-ss", String(at), "-i", file, "-vf", `crop=8:8:${x}:${y},scale=1:1`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])];
}
/** Nivelul (dB) intr-o banda ingusta in jurul frecventei. */
function level(file: string, hz: number, from: number, to: number) {
  const out = execFileSync("bash", ["-c", 'ffmpeg -hide_banner -ss "$1" -to "$2" -i "$0" -af "bandpass=f=$3:width_type=h:w=20,bandpass=f=$3:width_type=h:w=20,volumedetect" -vn -f null - 2>&1', file, String(from), String(to), String(hz)]).toString();
  return Number(/mean_volume: (-?[\d.]+)/.exec(out)![1]);
}

describe("AI Influencer: randarea reluarii (ffmpeg real)", async () => {
  const { importVideoFile } = await import("@/server/services/videos");
  const { importSound } = await import("@/server/services/assets");
  const { claimNext } = await import("@/server/jobs/queue");
  const { runJob } = await import("@/server/jobs/runner");
  const { createPage } = await import("@/server/services/pages");
  const { probe } = await import("@/server/media/ffprobe");
  const { fromStorageRel } = await import("@/server/config");
  const { getDb, schema, runMigrations, closeDb } = await import("@/server/db/client");
  const { eq } = await import("drizzle-orm");
  const ai = await import("@/server/services/ai-influencer");
  const db = getDb();
  const now = Date.now();
  let out = "";
  let noSound = "";

  afterAll(() => closeDb());
  beforeAll(async () => {
    await runMigrations();
    const files = ["original.mp4", "clean.mp4"].map((f) => path.join(tmp, f));
    clip(files[0], 440, "yellow");
    clip(files[1], 1000, "gray");
    const [original, clean] = [(await importVideoFile({ tmpPath: files[0], filename: "original.mp4" })).video.id, (await importVideoFile({ tmpPath: files[1], filename: "clean.mp4" })).video.id];
    const bg = path.join(tmp, "bg.mp3");
    ff("-f", "lavfi", "-i", "sine=frequency=3000:duration=3", bg);
    await importSound(bg, "bg.mp3", "sound");
    for (let j = await claimNext(["ingest"]); j; j = await claimNext(["ingest"])) await runJob(j, () => {});
    const page = await createPage({ name: "Dede", platform: "facebook" });
    await ai.updateAiPage(page.id, { aiInfluencer: true, autopilot: true, countFrom: 0 });
    await ai.updateClipKit(original, { cleanVideoId: clean, subtitles: "1\n00:00:08,000 --> 00:00:10,000\nNever boil your lentils", info: ["Ready in 25 minutes"] });
    await db.insert(schema.pageReels).values({ pageId: page.id, externalId: "r", title: "My friend, never boil lentils", views: 5000, publishedAt: now - 7.2 * 86_400_000, updatedAt: now });
    await ai.updateAiItem(page.id, "r", { action: "link", videoId: original });
    const [r] = await ai.runAiInfluencer({ now, refresh: async (id) => void (await db.update(schema.pages).set({ statsAt: now }).where(eq(schema.pages.id, id))) });
    expect(r.note).toBeUndefined();
    expect(r.scheduled).not.toBeNull();
    for (let j = await claimNext(["render"]); j; j = await claimNext(["render"])) await runJob(j, () => {});
    const [render] = await db.select().from(schema.renders);
    expect(render.error).toBeNull();
    out = fromStorageRel(render.outputPath!);
    // Aceeasi reluare, fara fundal nou: doar vocea trecuta prin montaj.
    const { enqueue } = await import("@/server/jobs/queue");
    const variantParams = { ...render.variantParams, ai: { ...render.variantParams.ai!, soundAssetId: null } };
    await db.insert(schema.renders).values({ ...render, id: "rnd_plain", variantParams, status: "queued", outputPath: null });
    await enqueue("render", "rnd_plain", {}, 5);
    for (let j = await claimNext(["render"]); j; j = await claimNext(["render"])) await runJob(j, () => {});
    noSound = fromStorageRel((await db.select().from(schema.renders).where(eq(schema.renders.id, "rnd_plain")))[0].outputPath!);
  });

  it("imaginea e oglindita, din varianta curata, fara scrisul vechi", () => {
    const [left, right, bar] = [pixel(out, 1, 60, 900), pixel(out, 1, 1010, 900), pixel(out, 1, 300, 1545)];
    expect(left[2]).toBeGreaterThan(150);
    expect(left[0]).toBeLessThan(90);
    expect(right[0]).toBeGreaterThan(150);
    // Banda galbena (scrisul ars) nu mai e; in locul ei e cea gri.
    expect(Math.abs(bar[0] - bar[2])).toBeLessThan(40);
  });

  it("sunetul are timpi curati, de la cap la coada", () => {
    for (const file of [out, noSound]) {
    const pts = execFileSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "packet=pts_time", "-of", "csv=p=0", file]).toString().split("\n").map(parseFloat).filter(Number.isFinite);
    const steps = pts.slice(1).map((t, i) => t - pts[i]);
    expect(Math.max(...steps)).toBeLessThan(0.022);
    expect(Math.min(...steps.slice(0, -1))).toBeGreaterThan(0.021);
    }
  });

  it("vocea originala ramane, fundalul nou intra, iar pauza e mai scurta", async () => {
    expect(level(out, 440, 1, 3)).toBeGreaterThan(-30);
    expect(level(out, 3000, 1, 3)).toBeGreaterThan(-60);
    expect(level(out, 3000, 1, 3)).toBeLessThan(level(out, 440, 1, 3) - 8);
    // Sunetul variantei curate nu se aude.
    expect(level(out, 1000, 1, 3)).toBeLessThan(level(out, 440, 1, 3) - 25);
    const p = await probe(out);
    expect(p.durationMs).toBeGreaterThan(9500);
    expect(p.durationMs).toBeLessThan(11_300);
  });
});
