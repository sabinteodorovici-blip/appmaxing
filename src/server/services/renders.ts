import { and, desc, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import { enqueue, cancelByRef } from "../jobs/queue";
import { generateVariant, IDENTITY_VARIANT, type VariantParams } from "@/lib/variant";
import { mergeSpec } from "@/lib/template-schema";
import { getEdit, resolveEditSpec, type Edit } from "./edits";
import { getPage, listPages, type Page } from "./pages";
import { getTemplate } from "./templates";
import * as storage from "../storage";
import { ownedBy } from "../scope";
import { countOverlayUse, overlaysFor } from "./content";
import { templateAllowed, firstAllowedTemplate } from "./templates";

const { renders, pages, edits, videos } = schema;
export type Render = typeof renders.$inferSelect;

async function specFor(edit: Edit, page: Page | null) {
  // Template-ul implicit al Paginii se aplica doar cand editul nu are template ales.
  if (page?.defaultTemplateId && !edit.templateId) {
    const tpl = await getTemplate(page.defaultTemplateId);
    if (tpl) return mergeSpec(tpl.spec, edit.overrides);
  }
  // Template-ul editului nu e permis in workspace-ul Paginii: folosim template-ul implicit al Paginii
  // sau primul template permis acolo.
  if (page?.workspaceId && edit.templateId) {
    const tpl = await getTemplate(edit.templateId);
    if (tpl && !templateAllowed(tpl, page.workspaceId)) {
      const pageTpl = page.defaultTemplateId ? await getTemplate(page.defaultTemplateId) : null;
      const alt = pageTpl && templateAllowed(pageTpl, page.workspaceId) ? pageTpl : await firstAllowedTemplate(page.workspaceId, edit.ownerId);
      if (alt) return mergeSpec(alt.spec, edit.overrides);
    }
  }
  return resolveEditSpec(edit);
}

/** Varianta pentru (edit, Pagina), cu overlay-urile workspace-ului si repurposing-ul Paginii. */
async function variantForPage(edit: Edit, page: Page, spec: Awaited<ReturnType<typeof specFor>>, nonce?: string) {
  const ov = await overlaysFor(page, edit.videoId);
  const params = generateVariant({
    videoId: edit.videoId,
    page,
    spec,
    hooks: edit.hooks,
    contentOverlays: ov.content.map((o) => o.text),
    accountOverlays: ov.account.map((o) => o.text),
    nonce,
  });
  const chosen = new Set(Object.values(params.hookTexts));
  const used = [...ov.content, ...ov.account].filter((o) => chosen.has(o.text.trim())).map((o) => o.id);
  return { params, used };
}

export async function variantFor(edit: Edit, page: Page | null): Promise<VariantParams> {
  const spec = await specFor(edit, page);
  if (!page) return { ...IDENTITY_VARIANT, hookTexts: Object.fromEntries(edit.hooks.map((h) => [h.id, h.text])) };
  return (await variantForPage(edit, page, spec, "preview")).params;
}

/** Workspace-ul clipului: "all" inseamna doar Paginile din el (null = toate Paginile). */
async function videoWorkspace(videoId: string) {
  const [v] = await getDb().select({ ws: schema.videos.workspaceId }).from(schema.videos).where(eq(schema.videos.id, videoId)).limit(1);
  return v?.ws ?? null;
}

/**
 * Porneste randari pentru un edit.
 * pageIds = null -> un singur render "master" fara variatie; "all" -> Paginile active din workspace-ul clipului.
 */
export async function enqueueRenders(editId: string, pageIds: string[] | "all" | null) {
  const edit = await getEdit(editId);
  if (!edit) throw new Error("Edit not found");
  const db = getDb();
  const targets: Array<Page | null> =
    pageIds === null
      ? [null]
      : pageIds === "all"
        ? await listPages(true, await videoWorkspace(edit.videoId))
        : (await Promise.all(pageIds.map((id) => getPage(id)))).filter((p): p is Page => !!p);
  if (targets.length === 0) throw new Error("You have no active Pages. Connect an account or add Pages first.");
  const batchId = newId("bat");
  const ids: string[] = [];
  for (const page of targets) {
    const id = newId("rnd");
    const spec = await specFor(edit, page);
    let variantParams: VariantParams;
    if (page) {
      // Cu repurposing, fiecare randare primeste alt nonce = alt fisier la fiecare upload.
      const v = await variantForPage(edit, page, spec, page.repurpose ? id : undefined);
      variantParams = v.params;
      await countOverlayUse(v.used);
    } else variantParams = await variantFor(edit, null);
    await db
      .insert(renders)
      .values({ id, ownerId: edit.ownerId, editId, pageId: page?.id ?? null, batchId, variantParams, specSnapshot: spec, status: "queued" });
    await enqueue("render", id, {}, 5);
    ids.push(id);
  }
  return { batchId, renderIds: ids };
}

export async function listRenders(opts: { editId?: string; limit?: number } = {}) {
  return getDb()
    .select({ render: renders, pageName: pages.name, platform: pages.platform, editName: edits.name, videoId: edits.videoId, videoThumb: videos.thumbPath })
    .from(renders)
    .innerJoin(edits, eq(renders.editId, edits.id))
    .innerJoin(videos, eq(edits.videoId, videos.id))
    .leftJoin(pages, eq(renders.pageId, pages.id))
    .where(and(await ownedBy(renders.ownerId), opts.editId ? eq(renders.editId, opts.editId) : undefined))
    .orderBy(desc(renders.createdAt))
    .limit(opts.limit ?? 200);
}

export async function getRender(id: string) {
  const [row] = await getDb()
    .select()
    .from(renders)
    .where(and(eq(renders.id, id), await ownedBy(renders.ownerId)))
    .limit(1);
  return row ?? null;
}

export async function cancelRender(id: string) {
  if (!(await getRender(id))) return;
  await cancelByRef(id);
  await getDb()
    .update(renders)
    .set({ status: "canceled", finishedAt: Date.now() })
    .where(and(eq(renders.id, id), inArray(renders.status, ["queued", "running"])));
}

export async function retryRender(id: string) {
  const r = await getRender(id);
  if (!r) return;
  await getDb().update(renders).set({ status: "queued", progress: 0, error: null }).where(eq(renders.id, id));
  await enqueue("render", id, {}, 5);
}

export async function deleteRender(id: string) {
  const r = await getRender(id);
  if (!r) return;
  await cancelByRef(id);
  await storage.remove(r.outputPath);
  await storage.remove(r.thumbPath);
  await getDb().delete(renders).where(eq(renders.id, id));
}

export async function renderStats() {
  const rows = await getDb()
    .select({ status: renders.status, n: sql<number>`count(*)::int` })
    .from(renders)
    .where(await ownedBy(renders.ownerId))
    .groupBy(renders.status);
  const out: Record<string, number> = {};
  rows.forEach((r) => (out[r.status] = r.n));
  return out;
}

/**
 * Elibereaza spatiu in storage: sterge fisierele MP4 finale mai vechi de `days` zile
 * (randul ramane, cu thumbnail, si poate fi reranderat cu Reincearca).
 */
export async function expireOldRenderFiles(days: number) {
  if (!days || days <= 0) return 0;
  const db = getDb();
  const old = await db
    .select({ id: renders.id, out: renders.outputPath })
    .from(renders)
    .where(and(isNotNull(renders.outputPath), lt(renders.finishedAt, Date.now() - days * 86400_000)));
  for (const r of old) {
    await storage.remove(r.out);
    await db.update(renders).set({ outputPath: null, error: `File deleted automatically after ${days} days` }).where(eq(renders.id, r.id));
  }
  return old.length;
}
