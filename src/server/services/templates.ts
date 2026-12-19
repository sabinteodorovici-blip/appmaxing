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

export function seedTemplates() {
  const db = getDb();
  if (db.select({ id: templates.id }).from(templates).limit(1).get()) return;
  for (const t of STARTER_TEMPLATES) {
    db.insert(templates)
      .values({ id: newId("tpl"), name: t.name, spec: templateSpecSchema.parse(t.spec), isDefault: !!t.isDefault })
      .run();
  }
}

export function listTemplates() {
  seedTemplates();
  return getDb().select().from(templates).orderBy(asc(templates.createdAt)).all();
}

export function getTemplate(id: string) {
  return getDb().select().from(templates).where(eq(templates.id, id)).get() ?? null;
}

export function getDefaultTemplate() {
  seedTemplates();
  const db = getDb();
  return (
    db.select().from(templates).where(eq(templates.isDefault, true)).get() ??
    db.select().from(templates).orderBy(asc(templates.createdAt)).get()!
  );
}

export function createTemplate(name: string, spec: unknown) {
  const id = newId("tpl");
  getDb().insert(templates).values({ id, name, spec: templateSpecSchema.parse(spec) }).run();
  return getTemplate(id)!;
}

export function updateTemplate(id: string, data: { name?: string; spec?: unknown; isDefault?: boolean }) {
  const db = getDb();
  const cur = getTemplate(id);
  if (!cur) return null;
  const patch: Partial<Template> = { updatedAt: Date.now() };
  if (data.name) patch.name = data.name;
  if (data.spec) {
    patch.spec = templateSpecSchema.parse(data.spec) as TemplateSpec;
    patch.version = cur.version + 1;
  }
  if (data.isDefault) {
    db.update(templates).set({ isDefault: false }).run();
    patch.isDefault = true;
  }
  db.update(templates).set(patch).where(eq(templates.id, id)).run();
  return getTemplate(id);
}

export function duplicateTemplate(id: string) {
  const t = getTemplate(id);
  if (!t) return null;
  return createTemplate(`${t.name} (copie)`, t.spec);
}

export function deleteTemplate(id: string) {
  const db = getDb();
  const t = getTemplate(id);
  db.delete(templates).where(eq(templates.id, id)).run();
  if (t?.isDefault) {
    const first = db.select().from(templates).orderBy(asc(templates.createdAt)).get();
    if (first) db.update(templates).set({ isDefault: true }).where(eq(templates.id, first.id)).run();
  }
}
