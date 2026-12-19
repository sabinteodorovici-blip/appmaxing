import fs from "node:fs";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { fromStorageRel } from "../config";
import { newId } from "@/lib/utils";
import { enqueue, cancelByRef } from "../jobs/queue";
import { generateVariant, IDENTITY_VARIANT, type VariantParams } from "@/lib/variant";
import { mergeSpec } from "@/lib/template-schema";
import { getEdit, resolveEditSpec, type Edit } from "./edits";
import { getPage, listPages, type Page } from "./pages";
import { getTemplate } from "./templates";

const { renders, pages, edits, videos } = schema;
export type Render = typeof renders.$inferSelect;

function specFor(edit: Edit, page: Page | null) {
  // Template-ul implicit al Paginii se aplica doar cand editul nu are template ales.
  if (page?.defaultTemplateId && !edit.templateId) {
    const tpl = getTemplate(page.defaultTemplateId);
    if (tpl) return mergeSpec(tpl.spec, edit.overrides);
  }
  return resolveEditSpec(edit);
}

export function variantFor(edit: Edit, page: Page | null): VariantParams {
  const spec = specFor(edit, page);
  if (!page) return { ...IDENTITY_VARIANT, hookTexts: Object.fromEntries(edit.hooks.map((h) => [h.id, h.text])) };
  return generateVariant({ videoId: edit.videoId, page, spec, hooks: edit.hooks });
}

/**
 * Porneste randari pentru un edit.
 * pageIds = null -> un singur render "master" fara variatie; "all" -> toate Paginile active.
 */
export function enqueueRenders(editId: string, pageIds: string[] | "all" | null) {
  const edit = getEdit(editId);
  if (!edit) throw new Error("Edit inexistent");
  const db = getDb();
  const targets: Array<Page | null> =
    pageIds === null
      ? [null]
      : pageIds === "all"
        ? listPages(true)
        : pageIds.map((id) => getPage(id)).filter((p): p is Page => !!p);
  if (targets.length === 0) throw new Error("Nu ai nicio Pagina activa. Adauga Pagini in sectiunea Pagini.");
  const batchId = newId("bat");
  const ids: string[] = [];
  for (const page of targets) {
    const id = newId("rnd");
    const spec = specFor(edit, page);
    const variantParams = page
      ? generateVariant({ videoId: edit.videoId, page, spec, hooks: edit.hooks })
      : variantFor(edit, null);
    db.insert(renders)
      .values({ id, editId, pageId: page?.id ?? null, batchId, variantParams, specSnapshot: spec, status: "queued" })
      .run();
    enqueue("render", id, {}, 5);
    ids.push(id);
  }
  return { batchId, renderIds: ids };
}

export function listRenders(opts: { editId?: string; limit?: number } = {}) {
  const db = getDb();
  return db
    .select({ render: renders, pageName: pages.name, platform: pages.platform, editName: edits.name, videoId: edits.videoId, videoThumb: videos.thumbPath })
    .from(renders)
    .innerJoin(edits, eq(renders.editId, edits.id))
    .innerJoin(videos, eq(edits.videoId, videos.id))
    .leftJoin(pages, eq(renders.pageId, pages.id))
    .where(opts.editId ? eq(renders.editId, opts.editId) : undefined)
    .orderBy(desc(renders.createdAt))
    .limit(opts.limit ?? 200)
    .all();
}

export function getRender(id: string) {
  return getDb().select().from(renders).where(eq(renders.id, id)).get() ?? null;
}

export function cancelRender(id: string) {
  cancelByRef(id);
  getDb()
    .update(renders)
    .set({ status: "canceled", finishedAt: Date.now() })
    .where(and(eq(renders.id, id), inArray(renders.status, ["queued", "running"])))
    .run();
}

export function retryRender(id: string) {
  const r = getRender(id);
  if (!r) return;
  getDb().update(renders).set({ status: "queued", progress: 0, error: null }).where(eq(renders.id, id)).run();
  enqueue("render", id, {}, 5);
}

export function deleteRender(id: string) {
  const r = getRender(id);
  if (!r) return;
  cancelByRef(id);
  for (const p of [r.outputPath, r.thumbPath]) if (p) fs.rmSync(fromStorageRel(p), { force: true });
  getDb().delete(renders).where(eq(renders.id, id)).run();
}

export function renderStats() {
  const rows = getDb().select({ status: renders.status }).from(renders).all();
  const out: Record<string, number> = {};
  rows.forEach((r) => (out[r.status] = (out[r.status] ?? 0) + 1));
  return out;
}
