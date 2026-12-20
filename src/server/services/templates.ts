import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { currentUid, ownedBy } from "../scope";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import { templateSpecSchema, type TemplateSpec } from "@/lib/template-schema";

const { templates } = schema;
export type Template = typeof templates.$inferSelect;

/** Doar text hook, fara subtitrari: nu are nevoie de transcriere (Whisper). */
export const HOOKS_ONLY_NAME = "Hooks Only";

export const STARTER_TEMPLATES: Array<{ name: string; spec: unknown; isDefault?: boolean }> = [
  {
    name: HOOKS_ONLY_NAME,
    isDefault: true,
    spec: {
      hook: { font: "TikTok Sans ExtraBold", size: 82, color: "#FFFFFF", outlineColor: "#000000", outlineWidth: 3, uppercase: false, y: 0.17, animation: "none" },
      captions: { enabled: false },
    },
  },
  {
    name: "Volt Bold",
    spec: {
      hook: { font: "TikTok Sans ExtraBold", size: 82, color: "#FFFFFF", outlineColor: "#000000", outlineWidth: 3, uppercase: false, y: 0.17, animation: "none" },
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

const seeded = new Set<string>();

/** Fiecare cont primeste template-urile de start la prima folosire. */
export async function seedTemplates() {
  const uid = await currentUid();
  const key = uid ?? "__system__";
  if (seeded.has(key)) return;
  const db = getDb();
  const [any] = await db.select({ id: templates.id }).from(templates).where(await ownedBy(templates.ownerId)).limit(1);
  if (!any) {
    for (const t of STARTER_TEMPLATES) {
      await db
        .insert(templates)
        .values({ id: newId("tpl"), ownerId: uid, name: t.name, spec: templateSpecSchema.parse(t.spec), isDefault: !!t.isDefault });
    }
  } else if (uid) {
    // Conturile create inainte de "Hooks Only" il primesc o singura data, ca template implicit.
    const own = eq(templates.ownerId, uid);
    const [has] = await db
      .select({ id: templates.id })
      .from(templates)
      .where(and(own, eq(templates.name, HOOKS_ONLY_NAME)))
      .limit(1);
    if (!has) {
      const t = STARTER_TEMPLATES[0];
      await db.update(templates).set({ isDefault: false }).where(own);
      await db
        .insert(templates)
        .values({ id: newId("tpl"), ownerId: uid, name: t.name, spec: templateSpecSchema.parse(t.spec), isDefault: true });
    }
  }
  seeded.add(key);
}

export async function listTemplates() {
  await seedTemplates();
  return getDb()
    .select()
    .from(templates)
    .where(await ownedBy(templates.ownerId))
    .orderBy(asc(templates.createdAt));
}

export async function getTemplate(id: string) {
  const [row] = await getDb()
    .select()
    .from(templates)
    .where(and(eq(templates.id, id), await ownedBy(templates.ownerId)))
    .limit(1);
  return row ?? null;
}

async function firstTemplate() {
  const [row] = await getDb()
    .select()
    .from(templates)
    .where(await ownedBy(templates.ownerId))
    .orderBy(asc(templates.createdAt))
    .limit(1);
  return row ?? null;
}

/** Template-ul implicit al contului curent, sau al contului dat (worker-ul randeaza pentru toti clientii). */
export async function getDefaultTemplate(ownerId?: string | null) {
  if (ownerId !== undefined && (await currentUid()) === null) {
    const own = ownerId ? eq(templates.ownerId, ownerId) : isNull(templates.ownerId);
    const [def] = await getDb()
      .select()
      .from(templates)
      .where(own)
      .orderBy(desc(templates.isDefault), asc(templates.createdAt))
      .limit(1);
    if (def) return def;
  }
  await seedTemplates();
  const [def] = await getDb()
    .select()
    .from(templates)
    .where(and(eq(templates.isDefault, true), await ownedBy(templates.ownerId)))
    .limit(1);
  return def ?? (await firstTemplate())!;
}

/** Template-ul poate fi folosit in workspace-ul dat? (lista goala = peste tot) */
export function templateAllowed(t: Pick<Template, "workspaceIds">, workspaceId: string | null | undefined) {
  return !t.workspaceIds?.length || (!!workspaceId && t.workspaceIds.includes(workspaceId));
}

/** Primul template permis in workspace (pentru proprietarul dat; worker-ul ruleaza ca sistem). */
export async function firstAllowedTemplate(workspaceId: string, ownerId: string | null) {
  const own = ownerId ? eq(templates.ownerId, ownerId) : isNull(templates.ownerId);
  const rows = await getDb().select().from(templates).where(own).orderBy(desc(templates.isDefault), asc(templates.createdAt));
  return rows.find((t) => t.workspaceIds.includes(workspaceId)) ?? rows.find((t) => templateAllowed(t, workspaceId)) ?? null;
}

export async function createTemplate(name: string, spec: unknown) {
  const id = newId("tpl");
  await getDb().insert(templates).values({ id, ownerId: await currentUid(), name, spec: templateSpecSchema.parse(spec) });
  return (await getTemplate(id))!;
}

export async function updateTemplate(id: string, data: { name?: string; spec?: unknown; isDefault?: boolean; workspaceIds?: string[] }) {
  const db = getDb();
  const cur = await getTemplate(id);
  if (!cur) return null;
  const patch: Partial<Template> = { updatedAt: Date.now() };
  if (data.name) patch.name = data.name;
  if (data.spec) {
    patch.spec = templateSpecSchema.parse(data.spec) as TemplateSpec;
    patch.version = cur.version + 1;
  }
  if (data.workspaceIds) {
    const ws = await getDb().select({ id: schema.workspaces.id }).from(schema.workspaces).where(await ownedBy(schema.workspaces.ownerId));
    const ok = new Set(ws.map((w) => w.id));
    patch.workspaceIds = [...new Set(data.workspaceIds)].filter((w) => ok.has(w));
  }
  if (data.isDefault) {
    await db.update(templates).set({ isDefault: false }).where(and(eq(templates.isDefault, true), await ownedBy(templates.ownerId)));
    patch.isDefault = true;
  }
  await db.update(templates).set(patch).where(eq(templates.id, id));
  return getTemplate(id);
}

export async function duplicateTemplate(id: string) {
  const t = await getTemplate(id);
  if (!t) return null;
  return createTemplate(`${t.name} (copy)`, t.spec);
}

export async function deleteTemplate(id: string) {
  const db = getDb();
  const t = await getTemplate(id);
  if (!t) return;
  await db.delete(templates).where(eq(templates.id, id));
  if (t?.isDefault) {
    const first = await firstTemplate();
    if (first) await db.update(templates).set({ isDefault: true }).where(eq(templates.id, first.id));
  }
}
