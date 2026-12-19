import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import { templateSpecSchema, type TemplateSpec } from "@/lib/template-schema";

const { templates } = schema;
export type Template = typeof templates.$inferSelect;

export const STARTER_TEMPLATES: Array<{ name: string; spec: unknown; isDefault?: boolean }> = [
  {
    name: "Volt Bold",
    isDefault: true,
    spec: {
      hook: { font: "Anton", size: 92, color: "#FFFFFF", outlineColor: "#000000", outlineWidth: 7, y: 0.17, animation: "pop" },
      captions: { font: "Poppins ExtraBold", size: 74, highlightColor: "#B8FF3C", y: 0.66, maxWords: 3 },
    },
  },
  {
    name: "Clean Pill",
    spec: {
      hook: {
        font: "Poppins ExtraBold", size: 64, color: "#0E0F14", box: true, boxColor: "#FFFFFF", boxOpacity: 1,
        boxPadding: 20, uppercase: false, y: 0.2, animation: "slide",
      },
      captions: { font: "Poppins Bold", size: 64, highlightColor: "#7C5CFF", outlineWidth: 4, y: 0.72, uppercase: false, maxWords: 4 },
    },
  },
  {
    name: "Minimal Bottom",
    spec: {
      hook: { font: "Bebas Neue", size: 100, outlineWidth: 4, y: 0.12, animation: "fade" },
      captions: { font: "Poppins Bold", size: 56, highlightColor: "#FFD60A", outlineWidth: 4, y: 0.8, maxWords: 5, pop: false },
      crop: { mode: "blurpad" },
    },
  },
];

let seeded = false;

export async function seedTemplates() {
  if (seeded) return;
  const db = getDb();
  const [any] = await db.select({ id: templates.id }).from(templates).limit(1);
  if (!any) {
    for (const t of STARTER_TEMPLATES) {
      await db
        .insert(templates)
        .values({ id: newId("tpl"), name: t.name, spec: templateSpecSchema.parse(t.spec), isDefault: !!t.isDefault });
    }
  }
  seeded = true;
}

export async function listTemplates() {
  await seedTemplates();
  return getDb().select().from(templates).orderBy(asc(templates.createdAt));
}

export async function getTemplate(id: string) {
  const [row] = await getDb().select().from(templates).where(eq(templates.id, id)).limit(1);
  return row ?? null;
}

async function firstTemplate() {
  const [row] = await getDb().select().from(templates).orderBy(asc(templates.createdAt)).limit(1);
  return row ?? null;
}

export async function getDefaultTemplate() {
  await seedTemplates();
  const [def] = await getDb().select().from(templates).where(eq(templates.isDefault, true)).limit(1);
  return def ?? (await firstTemplate())!;
}

export async function createTemplate(name: string, spec: unknown) {
  const id = newId("tpl");
  await getDb().insert(templates).values({ id, name, spec: templateSpecSchema.parse(spec) });
  return (await getTemplate(id))!;
}

export async function updateTemplate(id: string, data: { name?: string; spec?: unknown; isDefault?: boolean }) {
  const db = getDb();
  const cur = await getTemplate(id);
  if (!cur) return null;
  const patch: Partial<Template> = { updatedAt: Date.now() };
  if (data.name) patch.name = data.name;
  if (data.spec) {
    patch.spec = templateSpecSchema.parse(data.spec) as TemplateSpec;
    patch.version = cur.version + 1;
  }
  if (data.isDefault) {
    await db.update(templates).set({ isDefault: false }).where(eq(templates.isDefault, true));
    patch.isDefault = true;
  }
  await db.update(templates).set(patch).where(eq(templates.id, id));
  return getTemplate(id);
}

export async function duplicateTemplate(id: string) {
  const t = await getTemplate(id);
  if (!t) return null;
  return createTemplate(`${t.name} (copie)`, t.spec);
}

export async function deleteTemplate(id: string) {
  const db = getDb();
  const t = await getTemplate(id);
  await db.delete(templates).where(eq(templates.id, id));
  if (t?.isDefault) {
    const first = await firstTemplate();
    if (first) await db.update(templates).set({ isDefault: true }).where(eq(templates.id, first.id));
  }
}
