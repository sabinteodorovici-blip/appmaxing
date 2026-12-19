import fs from "node:fs";
import { Readable } from "node:stream";
import { fromStorageRel } from "@/server/config";
import * as storage from "@/server/storage";

/**
 * Serveste fisierele din storage.
 * - storage local: direct de pe disc, cu suport Range (necesar pentru derularea video).
 * - storage in cloud (Supabase / R2): redirect catre un URL semnat, valabil o ora. Browserul
 *   descarca direct din bucket, deci videoul nu trece prin functiile Vercel.
 */
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const rel = (await params).path.map(decodeURIComponent).join("/");
  let file: string;
  try {
    file = fromStorageRel(rel);
  } catch {
    return new Response("Interzis", { status: 403 });
  }
  const download = new URL(req.url).searchParams.get("download");
  const safeName = download ? download.replace(/[^\w.\-]+/g, "_") : undefined;

  if (storage.isRemote()) {
    const url = await storage.signedGetUrl(rel, { download: safeName, expiresIn: 3600 });
    // Cache 50 min in browser: thumbnail-urile nu mai cer cate un URL nou la fiecare afisare.
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=3000" } });
  }

  if (!fs.existsSync(file)) return new Response("Nu exista", { status: 404 });
  const stat = fs.statSync(file);
  const headers: Record<string, string> = {
    "Content-Type": storage.mimeFor(rel),
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-cache",
  };
  if (safeName) headers["Content-Disposition"] = `attachment; filename="${safeName}"`;

  const range = req.headers.get("range");
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m?.[1] ? Number(m[1]) : 0;
    let end = m?.[2] ? Number(m[2]) : stat.size - 1;
    if (!m?.[1] && m?.[2]) {
      start = Math.max(0, stat.size - Number(m[2]));
      end = stat.size - 1;
    }
    if (start >= stat.size || end >= stat.size || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${stat.size}` } });
    }
    const stream = Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(stat.size) } });
}
