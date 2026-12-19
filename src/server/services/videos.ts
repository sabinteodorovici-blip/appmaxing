import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { and, desc, eq, isNull, like, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { fromStorageRel, storageDirs, toStorageRel } from "../config";
import { enqueue, cancelByRef } from "../jobs/queue";
import { newId } from "@/lib/utils";

const { videos, edits, renders } = schema;
export type Video = typeof videos.$inferSelect;

const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi"]);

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
 * Importa un fisier deja scris pe disc (upload sau MCP). Il muta in storage/originals,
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
  const db = getDb();
  const ext = path.extname(args.filename).toLowerCase() || ".mp4";
  if (!VIDEO_EXT.has(ext)) {
    fs.rmSync(args.tmpPath, { force: true });
    throw new Error(`Format nesuportat: ${ext}`);
  }
  const hash = await sha256File(args.tmpPath);
  const existing = db.select().from(videos).where(eq(videos.sha256, hash)).get();
  if (existing) {
    fs.rmSync(args.tmpPath, { force: true });
    return { video: existing, duplicate: true };
  }
  const id = newId("vid");
  const dest = path.join(storageDirs.originals, `${id}${ext}`);
  fs.renameSync(args.tmpPath, dest);
  const size = fs.statSync(dest).size;
  const title = args.title?.trim() || path.basename(args.filename, path.extname(args.filename));
  db.insert(videos)
    .values({
      id,
      title,
      productId: args.productId || null,
      source: args.source ?? "upload",
      sha256: hash,
      originalPath: toStorageRel(dest),
      sizeBytes: size,
      tags: args.tags ?? [],
      status: "importing",
    })
    .run();
  enqueue("ingest", id, {}, 2);
  return { video: getVideo(id)!, duplicate: false };
}

export type VideoFilter = {
  q?: string;
  productId?: string;
  source?: string;
  status?: "all" | "untranscribed" | "transcribed" | "edited" | "rendered";
  tag?: string;
};

export function listVideos(f: VideoFilter = {}) {
  const db = getDb();
  const conds: SQL[] = [];
  if (f.q) conds.push(or(like(videos.title, `%${f.q}%`), like(videos.tags, `%${f.q}%`))!);
  if (f.productId === "none") conds.push(isNull(videos.productId));
  else if (f.productId) conds.push(eq(videos.productId, f.productId));
  if (f.source) conds.push(eq(videos.source, f.source));
  if (f.tag) conds.push(like(videos.tags, `%"${f.tag}"%`));
  // Subinterogari scrise explicit, cu nume de tabel complete (drizzle nu prefixeaza coloanele aici).
  const hasTranscript = sql<number>`exists(select 1 from transcripts t where t.video_id = "videos"."id")`;
  const editCount = sql<number>`(select count(*) from edits e where e.video_id = "videos"."id")`;
  const renderCount = sql<number>`(select count(*) from renders r join edits e on r.edit_id = e.id where e.video_id = "videos"."id" and r.status = 'done')`;
  if (f.status === "untranscribed") conds.push(sql`not ${hasTranscript}`);
  if (f.status === "transcribed") conds.push(sql`${hasTranscript}`);
  if (f.status === "edited") conds.push(sql`${editCount} > 0`);
  if (f.status === "rendered") conds.push(sql`${renderCount} > 0`);
  return db
    .select({
      video: videos,
      hasTranscript,
      editCount,
      renderCount,
    })
    .from(videos)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(videos.createdAt))
    .all()
    .map((r) => ({ ...r.video, hasTranscript: !!r.hasTranscript, editCount: r.editCount, renderCount: r.renderCount }));
}

export function getVideo(id: string) {
  return getDb().select().from(videos).where(eq(videos.id, id)).get() ?? null;
}

export const videoUpdateInput = z.object({
  title: z.string().min(1).max(200).optional(),
  productId: z.string().nullable().optional(),
  source: z.string().max(40).optional(),
  tags: z.array(z.string().max(40)).max(30).optional(),
});

export function updateVideo(id: string, input: z.infer<typeof videoUpdateInput>) {
  const data = videoUpdateInput.parse(input);
  getDb().update(videos).set(data).where(eq(videos.id, id)).run();
  return getVideo(id);
}

export function deleteVideo(id: string) {
  const db = getDb();
  const v = getVideo(id);
  if (!v) return;
  const renderRows = db
    .select({ id: renders.id, out: renders.outputPath, thumb: renders.thumbPath })
    .from(renders)
    .innerJoin(edits, eq(renders.editId, edits.id))
    .where(eq(edits.videoId, id))
    .all();
  for (const r of renderRows) {
    cancelByRef(r.id);
    for (const p of [r.out, r.thumb]) if (p) fs.rmSync(fromStorageRel(p), { force: true });
  }
  cancelByRef(id);
  for (const p of [v.originalPath, v.proxyPath, v.thumbPath, v.audioPath]) {
    if (p) fs.rmSync(fromStorageRel(p), { force: true });
  }
  fs.rmSync(path.join(storageDirs.transcripts, `${id}.json`), { force: true });
  db.delete(videos).where(eq(videos.id, id)).run();
}

export function allTags() {
  const set = new Set<string>();
  for (const r of getDb().select({ tags: videos.tags }).from(videos).all()) r.tags.forEach((t) => set.add(t));
  return [...set].sort();
}
