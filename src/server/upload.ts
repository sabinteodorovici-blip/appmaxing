import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { storageDirs, ensureDirs } from "./config";

/** Scrie corpul cererii direct pe disc (fara sa tina fisierul in memorie). */
export async function streamRequestToTemp(req: Request, filename: string) {
  ensureDirs();
  if (!req.body) throw new Error("Request has no file");
  const safe = path.basename(filename).replace(/[^\w.\- ]+/g, "_");
  const tmp = path.join(storageDirs.uploads, `${Date.now()}-${Math.random().toString(36).slice(2)}-${safe}`);
  await pipeline(Readable.fromWeb(req.body as import("node:stream/web").ReadableStream), fs.createWriteStream(tmp));
  return tmp;
}
