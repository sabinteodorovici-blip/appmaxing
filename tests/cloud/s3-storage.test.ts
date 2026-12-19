import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";

/**
 * Modul "cloud": storage compatibil S3 (ca Supabase Storage / R2) + Postgres.
 * Un server S3 minimal in memorie (path-style, fara verificarea semnaturii) joaca rolul bucket-ului.
 */
const objects = new Map<string, { body: Buffer; type: string }>();
const server = http.createServer((req, res) => {
  const url = new URL(req.url!, "http://x");
  const key = decodeURIComponent(url.pathname.replace(/^\/[^/]+\//, ""));
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (req.method === "PUT") {
      objects.set(key, { body: Buffer.concat(chunks), type: String(req.headers["content-type"] ?? "") });
      res.writeHead(200, { ETag: '"x"' }).end();
    } else if (req.method === "GET" || req.method === "HEAD") {
      const o = objects.get(key);
      if (!o) return res.writeHead(404, { "Content-Type": "application/xml" }).end("<Error><Code>NoSuchKey</Code></Error>");
      res.writeHead(200, { "Content-Type": o.type, "Content-Length": o.body.length, ETag: '"x"' });
      res.end(req.method === "GET" ? o.body : undefined);
    } else if (req.method === "DELETE") {
      objects.delete(key);
      res.writeHead(204).end();
    } else res.writeHead(400).end();
  });
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-s3-"));

function makeClip(file: string, seconds: number) {
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-f", "lavfi", "-i", `testsrc2=size=720x1280:rate=30:duration=${seconds}`,
    "-f", "lavfi", "-i", `sine=frequency=330:duration=${seconds}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file,
  ]);
}

describe("storage in cloud (S3) + Postgres", async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  process.env.DATABASE_URL = "pglite://memory";
  process.env.STORAGE_DRIVER = "s3";
  process.env.S3_ENDPOINT = `http://127.0.0.1:${port}`;
  process.env.S3_BUCKET = "appmaxing";
  process.env.S3_REGION = "us-east-1";
  process.env.S3_ACCESS_KEY_ID = "test";
  process.env.S3_SECRET_ACCESS_KEY = "test";
  process.env.APPMAXING_STORAGE = path.join(tmp, "cache");

  const { runMigrations, closeDb } = await import("@/server/db/client");
  const videosSvc = await import("@/server/services/videos");
  const { claimNext } = await import("@/server/jobs/queue");
  const { runJob } = await import("@/server/jobs/runner");
  const { upsertTranscript } = await import("@/server/services/transcripts");
  const { createEdit } = await import("@/server/services/edits");
  const { enqueueRenders, getRender, deleteRender } = await import("@/server/services/renders");
  const { importLogo } = await import("@/server/services/assets");
  const { probe } = await import("@/server/media/ffprobe");
  const filesRoute = await import("@/app/api/files/[...path]/route");

  async function drain() {
    for (let job = await claimNext(); job; job = await claimNext()) await runJob(job, () => {});
  }

  beforeAll(async () => {
    await runMigrations();
  });
  afterAll(async () => {
    await closeDb();
    server.close();
  });

  let videoId = "";

  it("importul urca originalul in bucket, iar worker-ul il descarca din nou daca lipseste din cache", async () => {
    const clip = path.join(tmp, "a.mp4");
    makeClip(clip, 3);
    const { video } = await videosSvc.importVideoFile({ tmpPath: clip, filename: "a.mp4" });
    videoId = video.id;
    expect(objects.has(video.originalPath)).toBe(true);
    // Simulam un worker pe alta masina: cache-ul local e gol.
    fs.rmSync(path.join(tmp, "cache"), { recursive: true, force: true });
    await drain(); // ingest + transcribe (transcrierea esueaza fara model Whisper, e in regula aici)
    const v = (await videosSvc.getVideo(videoId))!;
    expect(v.status).toBe("ready");
    expect(objects.has(v.thumbPath!)).toBe(true);
    expect(objects.has(v.proxyPath!)).toBe(true);
    // WAV-ul ramane doar local, nu umple bucket-ul.
    expect(objects.has(v.audioPath!)).toBe(false);
    expect(objects.get(v.proxyPath!)!.type).toBe("video/mp4");
  });

  it("randarea foloseste logo-ul din bucket si urca MP4-ul final", async () => {
    const png = path.join(tmp, "logo.png");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=300x120,format=rgba", "-frames:v", "1", png]);
    const logo = await importLogo(png, "logo.png");
    expect([logo.width, logo.height]).toEqual([300, 120]);
    expect(objects.has(logo.path)).toBe(true);
    await upsertTranscript(videoId, { model: "t", language: "en", words: [{ text: "Hello", start: 0, end: 500 }] });
    const edit = await createEdit(videoId);
    const { updateEdit } = await import("@/server/services/edits");
    await updateEdit(edit.id, { overrides: { logo: { enabled: true, assetId: logo.id } } });
    fs.rmSync(path.join(tmp, "cache"), { recursive: true, force: true });
    const { renderIds } = await enqueueRenders(edit.id, null);
    await drain();
    const r = (await getRender(renderIds[0]))!;
    expect(r.error).toBeNull();
    expect(r.status).toBe("done");
    const obj = objects.get(r.outputPath!)!;
    const out = path.join(tmp, "out.mp4");
    fs.writeFileSync(out, obj.body);
    const info = await probe(out);
    expect([info.width, info.height]).toEqual([1080, 1920]);
    await deleteRender(r.id);
    expect(objects.has(r.outputPath!)).toBe(false);
  });

  it("/api/files redirectioneaza catre un URL semnat din bucket", async () => {
    const v = (await videosSvc.getVideo(videoId))!;
    const res = await filesRoute.GET(new Request(`http://app/api/files/${v.thumbPath}`), {
      params: Promise.resolve({ path: v.thumbPath!.split("/") }),
    });
    expect(res.status).toBe(302);
    const loc = res.headers.get("location")!;
    expect(loc).toContain(`/appmaxing/${v.thumbPath}`);
    expect(loc).toContain("X-Amz-Signature=");
    const img = await fetch(loc);
    expect(img.status).toBe(200);
  });

  it("upload direct din browser: URL semnat, PUT in bucket, finalizare, duplicate oprite", async () => {
    const clip = path.join(tmp, "b.mp4");
    makeClip(clip, 2);
    const buf = fs.readFileSync(clip);
    const sha256 = (await import("node:crypto")).createHash("sha256").update(buf).digest("hex");
    const prep = await videosSvc.prepareDirectUpload({ filename: "b.mp4", sha256, size: buf.length, contentType: "video/mp4" });
    expect(prep.duplicate).toBe(false);
    if (prep.duplicate) return;
    const put = await fetch(prep.url, { method: "PUT", body: buf, headers: { "Content-Type": prep.contentType } });
    expect(put.status).toBe(200);
    const done = await videosSvc.completeDirectUpload({ id: prep.id, key: prep.key, filename: "b.mp4", sha256, source: "higgsfield" });
    expect(done.duplicate).toBe(false);
    expect(done.video.sizeBytes).toBe(buf.length);
    expect(done.video.source).toBe("higgsfield");
    const again = await videosSvc.prepareDirectUpload({ filename: "b-copy.mp4", sha256, size: buf.length });
    expect(again.duplicate).toBe(true);
    await expect(
      videosSvc.completeDirectUpload({ id: "vid_x", key: "originals/vid_y.mp4", filename: "x.mp4", sha256: "0".repeat(64) }),
    ).rejects.toThrow();
    await drain();
    expect((await videosSvc.getVideo(prep.id))!.status).toBe("ready");
  });

  it("stergerea unui video curata si bucket-ul", async () => {
    const v = (await videosSvc.getVideo(videoId))!;
    await videosSvc.deleteVideo(videoId);
    for (const p of [v.originalPath, v.thumbPath, v.proxyPath]) expect(objects.has(p!)).toBe(false);
  });
});
