import { and, desc, eq } from "drizzle-orm";
import { ownedBy } from "../scope";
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
  if (first) return [{ id: "h1", text: first, variants: rest.slice(0, 20), startMs: 0, endMs: null, y: null, align: "center" }];
  return [{ id: "h1", text: "Wait until you see this", variants: [], startMs: 0, endMs: null, y: null, align: "center" }];
}

export async function createEdit(videoId: string, templateId?: string | null) {
  const v = await getVideo(videoId);
  if (!v) throw new Error("Video not found");
  const [product] = v.productId
    ? await getDb().select({ angles: products.angles }).from(products).where(eq(products.id, v.productId)).limit(1)
    : [];
  const tpl = templateId ? await getTemplate(templateId) : await getDefaultTemplate();
  const id = newId("edt");
  await getDb()
    .insert(edits)
    .values({
      id,
      ownerId: v.ownerId,
      videoId,
      templateId: tpl?.id ?? null,
      name: v.title,
      hooks: defaultHooks(product?.angles),
      overrides: {},
    });
  return (await getEdit(id))!;
}

export async function getEdit(id: string) {
  const [row] = await getDb()
    .select()
    .from(edits)
    .where(and(eq(edits.id, id), await ownedBy(edits.ownerId)))
    .limit(1);
  return row ?? null;
}

export async function listEdits() {
  return getDb()
    .select({ edit: edits, video: videos })
    .from(edits)
    .innerJoin(videos, eq(edits.videoId, videos.id))
    .where(await ownedBy(edits.ownerId))
    .orderBy(desc(edits.updatedAt));
}

export async function editsForVideo(videoId: string) {
  return getDb()
    .select()
    .from(edits)
    .where(and(eq(edits.videoId, videoId), await ownedBy(edits.ownerId)))
    .orderBy(desc(edits.updatedAt));
}

export const editUpdateInput = z.object({
  name: z.string().min(1).max(200).optional(),
  templateId: z.string().nullable().optional(),
  overrides: editOverridesSchema.optional(),
  hooks: z.array(hookItemSchema).max(10).optional(),
  trimStartMs: z.number().int().min(0).optional(),
  trimEndMs: z.number().int().min(0).nullable().optional(),
});

export async function updateEdit(id: string, input: z.input<typeof editUpdateInput>) {
  const data = editUpdateInput.parse(input);
  if (!(await getEdit(id))) return null;
  await getDb()
    .update(edits)
    .set({ ...data, updatedAt: Date.now() })
    .where(eq(edits.id, id));
  return getEdit(id);
}

export async function deleteEdit(id: string) {
  await getDb()
    .delete(edits)
    .where(and(eq(edits.id, id), await ownedBy(edits.ownerId)));
}

/** Spec-ul final al unui edit: template-ul ales (sau cel implicit) + suprascrierile. */
export async function resolveEditSpec(edit: Edit) {
  const tpl = (edit.templateId && (await getTemplate(edit.templateId))) || (await getDefaultTemplate(edit.ownerId));
  return mergeSpec(tpl.spec, edit.overrides);
}
