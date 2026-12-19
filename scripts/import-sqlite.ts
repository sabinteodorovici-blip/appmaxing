/**
 * Muta datele din faza 1 (SQLite, data/appmaxing.db) in Postgres (local sau Supabase).
 *
 *   pnpm db:import-sqlite                       # din data/appmaxing.db
 *   pnpm db:import-sqlite -- --db alt/fisier.db
 *   pnpm db:import-sqlite -- --upload-files     # urca si storage/ in bucket (cand STORAGE_DRIVER=s3)
 *
 * Se poate rula de mai multe ori: randurile existente (acelasi id) sunt sarite.
 * Coada de joburi nu se copiaza; videourile neterminate primesc din nou jobul de import.
 */
import { loadEnvConfig } from "@next/env";
import fs from "node:fs";
import path from "node:path";

loadEnvConfig(process.cwd());

const args = process.argv.slice(2);
const dbArg = args.includes("--db") ? args[args.indexOf("--db") + 1] : "data/appmaxing.db";
const uploadFiles = args.includes("--upload-files");
const storageArg = args.includes("--storage") ? args[args.indexOf("--storage") + 1] : "storage";

type Row = Record<string, unknown>;
const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
const bool = (v: unknown) => v === 1 || v === true || v === "1";

async function main() {
  const sqlitePath = path.resolve(dbArg);
  if (!fs.existsSync(sqlitePath)) {
    console.error(`Nu gasesc baza SQLite: ${sqlitePath}`);
    process.exit(1);
  }
  const { default: Database } = await import("better-sqlite3");
  const lite = new Database(sqlitePath, { readonly: true });
  const all = (t: string) => {
    try {
      return lite.prepare(`SELECT * FROM ${t}`).all() as Row[];
    } catch {
      return [];
    }
  };

  const { getDb, schema, runMigrations, closeDb } = await import("../src/server/db/client");
  const { eq, sql } = await import("drizzle-orm");
  await runMigrations();
  const db = getDb();

  // Template-urile de start create automat in baza noua ar dubla template-urile vechi.
  const [{ n: editCount }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.edits);
  const oldTemplates = all("templates");
  if (oldTemplates.length && editCount === 0) {
    await db.update(schema.pages).set({ defaultTemplateId: null });
    await db.delete(schema.templates);
  }

  const counts: Record<string, number> = {};
  async function copy<T extends Row>(name: string, table: Parameters<typeof db.insert>[0], map: (r: Row) => T) {
    const rows = all(name).map(map);
    for (let i = 0; i < rows.length; i += 200) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await db.insert(table).values(rows.slice(i, i + 200) as any).onConflictDoNothing();
    }
    counts[name] = rows.length;
  }

  await copy("products", schema.products, (r) => ({
    id: r.id, name: r.name, sku: r.sku, url: r.url, image: r.image, notes: r.notes, createdAt: r.created_at,
  }));
  await copy("templates", schema.templates, (r) => ({
    id: r.id, name: r.name, spec: json(r.spec), version: r.version, isDefault: bool(r.is_default),
    createdAt: r.created_at, updatedAt: r.updated_at,
  }));
  await copy("assets", schema.assets, (r) => ({
    id: r.id, kind: r.kind, name: r.name, path: r.path, width: r.width, height: r.height, createdAt: r.created_at,
  }));
  await copy("pages", schema.pages, (r) => ({
    id: r.id, name: r.name, platform: r.platform, handle: r.handle, variantSalt: r.variant_salt,
    defaultTemplateId: r.default_template_id, hookPool: json(r.hook_pool), allowMirror: bool(r.allow_mirror),
    active: bool(r.active), createdAt: r.created_at,
  }));
  await copy("videos", schema.videos, (r) => ({
    id: r.id, productId: r.product_id, title: r.title, source: r.source, sha256: r.sha256,
    originalPath: r.original_path, proxyPath: r.proxy_path, thumbPath: r.thumb_path, audioPath: r.audio_path,
    width: r.width, height: r.height, durationMs: r.duration_ms, fps: r.fps, hasAudio: bool(r.has_audio),
    sizeBytes: r.size_bytes, status: r.status, error: r.error, tags: json(r.tags), createdAt: r.created_at,
  }));
  await copy("transcripts", schema.transcripts, (r) => ({
    id: r.id, videoId: r.video_id, model: r.model, language: r.language, words: json(r.words),
    editedWords: r.edited_words == null ? null : json(r.edited_words), createdAt: r.created_at, updatedAt: r.updated_at,
  }));
  await copy("edits", schema.edits, (r) => ({
    id: r.id, videoId: r.video_id, templateId: r.template_id, name: r.name, overrides: json(r.overrides),
    hooks: json(r.hooks), trimStartMs: r.trim_start_ms, trimEndMs: r.trim_end_ms, createdAt: r.created_at, updatedAt: r.updated_at,
  }));
  await copy("renders", schema.renders, (r) => ({
    id: r.id, editId: r.edit_id, pageId: r.page_id, batchId: r.batch_id, variantParams: json(r.variant_params),
    specSnapshot: json(r.spec_snapshot), outputPath: r.output_path, thumbPath: r.thumb_path,
    // Randarile neterminate nu mai au job in coada: le marcam ca anulate (se pot relua cu Reincearca).
    status: r.status === "queued" || r.status === "running" ? "canceled" : r.status,
    progress: r.progress, error: r.error, durationMs: r.duration_ms, sizeBytes: r.size_bytes,
    createdAt: r.created_at, finishedAt: r.finished_at,
  }));

  const { enqueue, latestJobFor } = await import("../src/server/jobs/queue");
  const importing = await db.select({ id: schema.videos.id }).from(schema.videos).where(eq(schema.videos.status, "importing"));
  for (const v of importing) {
    const last = await latestJobFor(v.id, "ingest");
    if (!last || !["queued", "running"].includes(last.status)) await enqueue("ingest", v.id, {}, 2);
  }

  console.log("Copiat din SQLite:", counts);
  if (importing.length) console.log(`${importing.length} videouri neterminate au primit din nou jobul de import.`);

  if (uploadFiles) {
    const { config } = await import("../src/server/config");
    if (config.storageDriver !== "s3") {
      console.log("STORAGE_DRIVER nu e s3: fisierele raman in storage/, nu am ce urca.");
    } else {
      const storage = await import("../src/server/storage");
      const root = path.resolve(storageArg);
      const rels = new Set<string>();
      for (const name of ["videos", "assets", "renders"]) {
        for (const r of all(name)) {
          for (const k of ["original_path", "proxy_path", "thumb_path", "path", "output_path"]) {
            if (typeof r[k] === "string") rels.add(r[k] as string);
          }
        }
      }
      let up = 0;
      for (const rel of rels) {
        const src = path.join(root, rel);
        if (!fs.existsSync(src)) continue;
        if (await storage.exists(rel)) continue;
        const dest = storage.writablePath(rel);
        if (path.resolve(dest) !== path.resolve(src)) fs.copyFileSync(src, dest);
        await storage.commit(rel);
        up++;
        process.stdout.write(`\rUrcat ${up}/${rels.size}`);
      }
      console.log(`\nFisiere urcate in bucket: ${up}`);
    }
  }
  lite.close();
  await closeDb();
}

main().catch((e) => {
  console.error("Importul a esuat:", e);
  process.exit(1);
});
