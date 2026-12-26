import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { S3Client } from "@aws-sdk/client-s3";
import { config, fromStorageRel } from "./config";

/**
 * Stratul de fisiere. Toate caile din DB sunt relative (ex. "renders/rnd_x.mp4").
 *
 * - driver "local": fisierele stau in config.storageDir (ca in faza 1, totul pe Mac).
 * - driver "s3": fisierele stau intr-un bucket compatibil S3 (Supabase Storage sau Cloudflare R2),
 *   iar config.storageDir e doar cache-ul local al worker-ului (descarca la nevoie, urca rezultatele).
 *
 * Worker-ul lucreaza mereu cu fisiere locale: `fetchLocal()` inainte de ffmpeg, `commit()` dupa.
 */

export const MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".json": "application/json",
};

export function mimeFor(rel: string) {
  return MIME[path.extname(rel).toLowerCase()] ?? "application/octet-stream";
}

export function isRemote() {
  return config.storageDriver === "s3";
}

const g = globalThis as unknown as { __appmaxingS3?: S3Client };

async function s3() {
  if (!g.__appmaxingS3) {
    const { S3Client } = await import("@aws-sdk/client-s3");
    if (!config.s3.endpoint || !config.s3.accessKeyId) {
      throw new Error("S3 storage not configured: set S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET");
    }
    g.__appmaxingS3 = new S3Client({
      endpoint: config.s3.endpoint,
      region: config.s3.region,
      forcePathStyle: config.s3.forcePathStyle,
      // SDK-ul nou adauga implicit checksum-uri CRC (aws-chunked) pe care Supabase/R2 si URL-urile
      // semnate folosite din browser nu le suporta bine. Le cerem doar cand operatia o impune.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials: { accessKeyId: config.s3.accessKeyId, secretAccessKey: config.s3.secretAccessKey },
      // Fara timeout, un download/upload R2 care se agata tinea jobul de randare blocat la nesfarsit
      // (worker la 0% CPU, ambele locuri ocupate). requestTimeout = cat poate sta socket-ul fara date;
      // dupa el SDK-ul reincearca (maxAttempts).
      requestHandler: { connectionTimeout: 10_000, requestTimeout: 60_000 },
      maxAttempts: 4,
    });
  }
  return g.__appmaxingS3;
}

/** Calea locala a unui fisier (in storage/ sau in cache). Nu garanteaza ca exista. */
export function localPath(rel: string) {
  return fromStorageRel(rel);
}

/** Calea locala unde poti scrie un fisier care va fi salvat sub `rel` (creeaza folderul). */
export function writablePath(rel: string) {
  const p = fromStorageRel(rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  return p;
}

/** Asigura ca fisierul exista local (il descarca din bucket daca e nevoie) si intoarce calea. */
export async function fetchLocal(rel: string): Promise<string> {
  const p = fromStorageRel(rel);
  if (fs.existsSync(p)) return p;
  if (!isRemote()) throw new Error(`File not found: ${rel}`);
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  const res = await (await s3()).send(new GetObjectCommand({ Bucket: config.s3.bucket, Key: rel }));
  if (!res.Body) throw new Error(`File not found in storage: ${rel}`);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.part-${process.pid}`;
  await pipeline(res.Body as Readable, fs.createWriteStream(tmp));
  fs.renameSync(tmp, p);
  return p;
}

/** Urca in bucket un fisier deja scris local la writablePath(rel). La driverul local nu face nimic. */
export async function commit(rel: string, opts: { keepLocal?: boolean } = {}) {
  if (!isRemote()) return;
  const p = fromStorageRel(rel);
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  const size = fs.statSync(p).size;
  await (await s3()).send(
    new PutObjectCommand({
      Bucket: config.s3.bucket,
      Key: rel,
      Body: fs.createReadStream(p),
      ContentLength: size,
      ContentType: mimeFor(rel),
    }),
  );
  if (opts.keepLocal === false) fs.rmSync(p, { force: true });
}

/** Muta un fisier temporar in storage sub `rel` (si il urca, la driverul s3). */
export async function putFile(rel: string, srcPath: string, opts: { keepLocal?: boolean } = {}) {
  const dest = writablePath(rel);
  try {
    fs.renameSync(srcPath, dest);
  } catch {
    // Alt disc (ex. /tmp vs. proiect): copiem si stergem sursa.
    fs.copyFileSync(srcPath, dest);
    fs.rmSync(srcPath, { force: true });
  }
  await commit(rel, opts);
}

export async function remove(rel: string | null | undefined) {
  if (!rel) return;
  fs.rmSync(fromStorageRel(rel), { force: true });
  if (!isRemote()) return;
  const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
  try {
    await (await s3()).send(new DeleteObjectCommand({ Bucket: config.s3.bucket, Key: rel }));
  } catch (e) {
    console.warn(`[storage] nu am putut sterge ${rel}: ${(e as Error).message}`);
  }
}

export async function exists(rel: string) {
  if (!isRemote()) return fs.existsSync(fromStorageRel(rel));
  const { HeadObjectCommand } = await import("@aws-sdk/client-s3");
  try {
    await (await s3()).send(new HeadObjectCommand({ Bucket: config.s3.bucket, Key: rel }));
    return true;
  } catch {
    return false;
  }
}

/** Dimensiunea fisierului din bucket (sau de pe disc). */
export async function sizeOf(rel: string): Promise<number | null> {
  if (!isRemote()) {
    const p = fromStorageRel(rel);
    return fs.existsSync(p) ? fs.statSync(p).size : null;
  }
  const { HeadObjectCommand } = await import("@aws-sdk/client-s3");
  try {
    const r = await (await s3()).send(new HeadObjectCommand({ Bucket: config.s3.bucket, Key: rel }));
    return r.ContentLength ?? null;
  } catch {
    return null;
  }
}

/** URL temporar de citire direct din bucket (folosit de /api/files cand storage-ul e in cloud). */
export async function signedGetUrl(rel: string, opts: { download?: string; expiresIn?: number } = {}) {
  const { GetObjectCommand } = await import("@aws-sdk/client-s3");
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  return getSignedUrl(
    await s3(),
    new GetObjectCommand({
      Bucket: config.s3.bucket,
      Key: rel,
      ResponseContentDisposition: opts.download ? `attachment; filename="${opts.download}"` : undefined,
    }),
    { expiresIn: opts.expiresIn ?? 3600 },
  );
}

/** URL temporar prin care browserul urca un fisier direct in bucket (ocolind limita de 4.5 MB a Vercel). */
export async function signedPutUrl(rel: string, contentType: string, expiresIn = 3600) {
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
  return getSignedUrl(await s3(), new PutObjectCommand({ Bucket: config.s3.bucket, Key: rel, ContentType: contentType }), {
    expiresIn,
  });
}

/** Scrie un stream (ex. corpul unei cereri) intr-un fisier local. */
export async function streamToFile(body: ReadableStream, dest: string) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), fs.createWriteStream(dest));
}
