import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { and, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { enqueue, cancelByRef } from "../jobs/queue";
import * as storage from "../storage";
import { newId } from "@/lib/utils";
import { currentUid, ownedBy } from "../scope";

const { videos, edits, renders } = schema;
export type Video = typeof videos.$inferSelect;

export const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"]);

export async function sha256File(file: string) {
  return new Promise<string>((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(file)
      .on("data", (d) => h.update(d))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", reject);
  });
}

/**
 * Importa un fisier deja scris pe disc (upload local sau MCP). Il muta in storage (originals/),
 * opreste duplicatele dupa sha256 si porneste jobul de ingest.
 */
export async function importVideoFile(args: {
  tmpPath: string;
  filename: string;
  productId?: string | null;
  source?: string;
  title?: string;
  tags?: string[];
}): Promise<{ video: Video; duplicate: boolean }> {
  const ext = path.extname(args.filename).toLowerCase() || ".mp4";
  if (!VIDEO_EXT.has(ext)) {
    fs.rmSync(args.tmpPath, { force: true });
    throw new Error(`Unsupported format: ${ext}`);
  }
  const hash = await sha256File(args.tmpPath);
  const existing = await findBySha(hash);
  if (existing) {
    fs.rmSync(args.tmpPath, { force: true });
    return { video: existing, duplicate: true };
  }
  const id = newId("vid");
  const rel = `originals/${id}${ext}`;
  const size = fs.statSync(args.tmpPath).size;
  await storage.putFile(rel, args.tmpPath);
  const video = await insertVideo({ id, rel, hash, size, ...args });
  return { video, duplicate: false };
}

export async function findBySha(hash: string) {
  const [row] = await getDb()
    .select()
    .from(videos)
    .where(and(eq(videos.sha256, hash), await ownedBy(videos.ownerId)))
    .limit(1);
  return row ?? null;
}

async function insertVideo(a: {
  id: string;
  rel: string;
  hash: string;
  size: number;
  filename: string;
  productId?: string | null;
  source?: string;
  title?: string;
  tags?: string[];
}) {
  const title = a.title?.trim() || path.basename(a.filename, path.extname(a.filename));
  await getDb()
    .insert(videos)
    .values({
      id: a.id,
      ownerId: await currentUid(),
      title,
      productId: a.productId || null,
      source: a.source ?? "upload",
      sha256: a.hash,
      originalPath: a.rel,
      sizeBytes: a.size,
      tags: a.tags ?? [],
      status: "importing",
    });
  await enqueue("ingest", a.id, {}, 2);
  return (await getVideo(a.id))!;
}

/**
 * Upload direct in bucket (storage in cloud): pasul 1. Browserul calculeaza sha256 inainte,
 * ca duplicatele sa fie oprite fara sa mai urce fisierul.
 */
export const directUploadInput = z.object({
  filename: z.string().min(1).max(300),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  size: z.number().int().positive(),
  contentType: z.string().max(100).optional(),
});

export async function prepareDirectUpload(input: z.infer<typeof directUploadInput>) {
  const data = directUploadInput.parse(input);
  const ext = path.extname(data.filename).toLowerCase() || ".mp4";
  if (!VIDEO_EXT.has(ext)) throw new Error(`Unsupported format: ${ext}`);
  const existing = await findBySha(data.sha256);
  if (existing) return { duplicate: true as const, video: existing };
  const id = newId("vid");
  const key = `originals/${id}${ext}`;
  const contentType = data.contentType || storage.mimeFor(key);
  const url = await storage.signedPutUrl(key, contentType);
  return { duplicate: false as const, id, key, url, contentType };
}

export const completeUploadInput = z.object({
  id: z.string().regex(/^vid_[\w-]+$/),
  key: z.string().regex(/^originals\/vid_[\w-]+\.\w+$/),
  filename: z.string().min(1).max(300),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  productId: z.string().nullish(),
  source: z.string().max(40).optional(),
  tags: z.array(z.string().max(40)).max(30).optional(),
});

/** Upload direct in bucket: pasul 2, dupa ce browserul a terminat de urcat fisierul. */
export async function completeDirectUpload(input: z.infer<typeof completeUploadInput>) {
  const data = completeUploadInput.parse(input);
  if (!data.key.startsWith(`originals/${data.id}.`)) throw new Error("Invalid key");
  const existing = await findBySha(data.sha256);
  if (existing) {
    await storage.remove(data.key);
    return { video: existing, duplicate: true };
  }
  const size = await storage.sizeOf(data.key);
  if (size == null) throw new Error("The file did not reach storage. Try again.");
  const video = await insertVideo({ ...data, rel: data.key, hash: data.sha256, size });
  return { video, duplicate: false };
}

export type VideoFilter = {
  q?: string;
  productId?: string;
  source?: string;
  status?: "all" | "untranscribed" | "transcribed" | "edited" | "rendered";
  tag?: string;
  workspaceId?: string; // "none" = fara workspace
};

export async function listVideos(f: VideoFilter = {}) {
  const db = getDb();
  const conds: SQL[] = [];
  const own = await ownedBy(videos.ownerId);
  if (own) conds.push(own);
  if (f.q) conds.push(or(ilike(videos.title, `%${f.q}%`), sql`${videos.tags}::text ilike ${`%${f.q}%`}`)!);
  if (f.productId === "none") conds.push(isNull(videos.productId));
  else if (f.productId) conds.push(eq(videos.productId, f.productId));
  if (f.source) conds.push(eq(videos.source, f.source));
  if (f.workspaceId === "none") conds.push(isNull(videos.workspaceId));
  else if (f.workspaceId) conds.push(eq(videos.workspaceId, f.workspaceId));
  if (f.tag) conds.push(sql`${videos.tags} @> ${JSON.stringify([f.tag])}::jsonb`);
  // Subinterogari scrise explicit, cu nume de tabel complete (drizzle nu prefixeaza coloanele aici).
  const hasTranscript = sql<boolean>`exists(select 1 from transcripts t where t.video_id = "videos"."id")`;
  const editCount = sql<number>`(select count(*)::int from edits e where e.video_id = "videos"."id")`;
  const renderCount = sql<number>`(select count(*)::int from renders r join edits e on r.edit_id = e.id where e.video_id = "videos"."id" and r.status = 'done')`;
  if (f.status === "untranscribed") conds.push(sql`not ${hasTranscript}`);
  if (f.status === "transcribed") conds.push(sql`${hasTranscript}`);
  if (f.status === "edited") conds.push(sql`${editCount} > 0`);
  if (f.status === "rendered") conds.push(sql`${renderCount} > 0`);
  const rows = await db
    .select({
      video: videos,
      hasTranscript,
      editCount,
      renderCount,
    })
    .from(videos)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(videos.createdAt));
  return rows.map((r) => ({ ...r.video, hasTranscript: !!r.hasTranscript, editCount: r.editCount, renderCount: r.renderCount }));
}

export async function getVideo(id: string) {
  const [row] = await getDb()
    .select()
    .from(videos)
    .where(and(eq(videos.id, id), await ownedBy(videos.ownerId)))
    .limit(1);
  return row ?? null;
}

export const videoUpdateInput = z.object({
  title: z.string().min(1).max(200).optional(),
  productId: z.string().nullable().optional(),
  source: z.string().max(40).optional(),
  tags: z.array(z.string().max(40)).max(30).optional(),
});

export async function updateVideo(id: string, input: z.infer<typeof videoUpdateInput>) {
  const data = videoUpdateInput.parse(input);
  if (!(await getVideo(id))) return null;
  if (Object.keys(data).length) await getDb().update(videos).set(data).where(eq(videos.id, id));
  return getVideo(id);
}

export async function deleteVideo(id: string) {
  const db = getDb();
  const v = await getVideo(id);
  if (!v) return;
  const renderRows = await db
    .select({ id: renders.id, out: renders.outputPath, thumb: renders.thumbPath })
    .from(renders)
    .innerJoin(edits, eq(renders.editId, edits.id))
    .where(eq(edits.videoId, id));
  for (const r of renderRows) {
    await cancelByRef(r.id);
    await storage.remove(r.out);
    await storage.remove(r.thumb);
  }
  await cancelByRef(id);
  for (const p of [v.originalPath, v.proxyPath, v.thumbPath, v.audioPath]) await storage.remove(p);
  await storage.remove(`transcripts/${id}.json`);
  await db.delete(videos).where(eq(videos.id, id));
}

export async function allTags() {
  const set = new Set<string>();
  for (const r of await getDb().select({ tags: videos.tags }).from(videos).where(await ownedBy(videos.ownerId))) r.tags.forEach((t) => set.add(t));
  return [...set].sort();
}
