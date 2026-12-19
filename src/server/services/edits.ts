import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import { editOverridesSchema, hookItemSchema, mergeSpec, type HookItem } from "@/lib/template-schema";
import { getDefaultTemplate, getTemplate } from "./templates";
import { getVideo } from "./videos";

const { edits, videos, products } = schema;
export type Edit = typeof edits.$inferSelect;

export function defaultHooks(angles: string[] = []): HookItem[] {
  // Daca produsul are unghiuri de vanzare, primul devine hook-ul, restul variante (alese per Pagina).
  const [first, ...rest] = angles.map((a) => a.trim()).filter(Boolean);
  if (first) return [{ id: "h1", text: first, variants: rest.slice(0, 20), startMs: 0, endMs: 3000 }];
  return [{ id: "h1", text: "Wait until you see this", variants: [], startMs: 0, endMs: 3000 }];
}

export function createEdit(videoId: string, templateId?: string | null) {
  const v = getVideo(videoId);
  if (!v) throw new Error("Video inexistent");
  // Citire sincrona directa (createEdit e apelat sincron si din scheduler).
  const product = v.productId ? getDb().select({ angles: products.angles }).from(products).where(eq(products.id, v.productId)).get() : null;
  const tpl = templateId ? getTemplate(templateId) : getDefaultTemplate();
  const id = newId("edt");
  getDb()
    .insert(edits)
    .values({
      id,
      videoId,
      templateId: tpl?.id ?? null,
      name: v.title,
      hooks: defaultHooks(product?.angles),
      overrides: {},
    })
    .run();
  return getEdit(id)!;
}

export function getEdit(id: string) {
  return getDb().select().from(edits).where(eq(edits.id, id)).get() ?? null;
}

export function listEdits() {
  return getDb()
    .select({ edit: edits, video: videos })
    .from(edits)
    .innerJoin(videos, eq(edits.videoId, videos.id))
    .orderBy(desc(edits.updatedAt))
    .all();
}

export function editsForVideo(videoId: string) {
  return getDb().select().from(edits).where(eq(edits.videoId, videoId)).orderBy(desc(edits.updatedAt)).all();
}

export const editUpdateInput = z.object({
  name: z.string().min(1).max(200).optional(),
  templateId: z.string().nullable().optional(),
  overrides: editOverridesSchema.optional(),
  hooks: z.array(hookItemSchema).max(10).optional(),
  trimStartMs: z.number().int().min(0).optional(),
  trimEndMs: z.number().int().min(0).nullable().optional(),
});

export function updateEdit(id: string, input: z.input<typeof editUpdateInput>) {
  const data = editUpdateInput.parse(input);
  getDb()
    .update(edits)
    .set({ ...data, updatedAt: Date.now() })
    .where(eq(edits.id, id))
    .run();
  return getEdit(id);
}

export function deleteEdit(id: string) {
  getDb().delete(edits).where(eq(edits.id, id)).run();
}

/** Spec-ul final al unui edit: template-ul ales (sau cel implicit) + suprascrierile. */
export function resolveEditSpec(edit: Edit) {
  const tpl = (edit.templateId && getTemplate(edit.templateId)) || getDefaultTemplate();
  return mergeSpec(tpl.spec, edit.overrides);
}
