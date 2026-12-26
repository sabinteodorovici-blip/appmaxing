import fs from "node:fs";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ensureDirs, storageDirs } from "./config";

const MAX_BYTES = Number(process.env.DOWNLOAD_MAX_MB ?? 2048) * 1024 * 1024;
const CT_EXT: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "video/x-matroska": ".mkv",
  "video/x-m4v": ".m4v",
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
  "audio/aac": ".aac",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/ogg": ".ogg",
};

function filenameFrom(url: URL, res: Response) {
  const cd = res.headers.get("content-disposition") ?? "";
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
  let name = m ? decodeURIComponent(m[1]) : path.basename(url.pathname) || "video";
  if (!path.extname(name)) {
    const ct = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    name += CT_EXT[ct] ?? ".mp4";
  }
  return name;
}

/**
 * Descarca un video de la un URL public (ex. linkul de download din Higgsfield) direct pe disc,
 * fara sa-l tina in memorie. Intoarce calea temporara si numele fisierului.
 */
export async function downloadToTemp(rawUrl: string, opts: { signal?: AbortSignal } = {}) {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http(s) links are supported");
  const res = await fetch(url, { redirect: "follow", signal: opts.signal ?? AbortSignal.timeout(15 * 60_000) });
  if (!res.ok || !res.body) throw new Error(`Download failed: HTTP ${res.status}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) throw new Error(`File too large (${Math.round(len / 1048576)} MB)`);
  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (ct.startsWith("text/html")) throw new Error("The link points to a web page, not a video file. Use the direct download link.");
  ensureDirs();
  const filename = filenameFrom(url, res);
  const safe = path.basename(filename).replace(/[^\w.\- ]+/g, "_");
  const tmp = path.join(storageDirs.uploads, `${Date.now()}-${Math.random().toString(36).slice(2)}-${safe}`);
  let seen = 0;
  const limit = new Transform({
    transform(chunk, _enc, cb) {
      seen += chunk.length;
      if (seen > MAX_BYTES) cb(new Error("File too large"));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), limit, fs.createWriteStream(tmp));
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return { tmpPath: tmp, filename: safe };
}

/** Copiaza un fisier local (doar pentru MCP prin stdio, pe acelasi calculator). */
export async function copyLocalToTemp(file: string) {
  const abs = path.resolve(file.replace(/^~(?=$|\/)/, process.env.HOME ?? "~"));
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Error(`File not found: ${abs}`);
  ensureDirs();
  const safe = path.basename(abs).replace(/[^\w.\- ]+/g, "_");
  const tmp = path.join(storageDirs.uploads, `${Date.now()}-${Math.random().toString(36).slice(2)}-${safe}`);
  await fs.promises.copyFile(abs, tmp);
  return { tmpPath: tmp, filename: safe };
}
