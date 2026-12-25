import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { WORKSPACE_COLORS } from "@/lib/workspace-colors";
import { newId } from "@/lib/utils";
import { currentUid, ownedBy } from "../scope";
import { checkClient } from "./clients";

const { workspaces, pages } = schema;
export type Workspace = typeof workspaces.$inferSelect;

export const workspaceInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  notes: z.string().max(2000).nullish(),
  productLink: z.string().trim().max(500).nullish(),
  ctaKeyword: z.string().trim().max(40).nullish(),
  clientId: z.string().nullish(),
});

export async function listWorkspaces() {
  return getDb().select().from(workspaces).where(await ownedBy(workspaces.ownerId)).orderBy(asc(workspaces.name));
}

export async function getWorkspace(id: string) {
  const [row] = await getDb()
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.id, id), await ownedBy(workspaces.ownerId)))
    .limit(1);
  return row ?? null;
}

export async function createWorkspace(raw: z.input<typeof workspaceInput>) {
  const data = workspaceInput.parse(raw);
  await checkClient(data.clientId);
  const existing = await listWorkspaces();
  const id = newId("ws");
  await getDb()
    .insert(workspaces)
    .values({
      id,
      ownerId: await currentUid(),
      name: data.name,
      color: data.color ?? WORKSPACE_COLORS[existing.length % WORKSPACE_COLORS.length],
      notes: data.notes ?? null,
      productLink: data.productLink || null,
      ctaKeyword: data.ctaKeyword || null,
      clientId: data.clientId || null,
    });
  return (await getWorkspace(id))!;
}

export async function updateWorkspace(id: string, raw: Partial<z.input<typeof workspaceInput>>) {
  if (!(await getWorkspace(id))) return null;
  const data = workspaceInput.partial().parse(raw);
  if (data.clientId !== undefined) data.clientId = data.clientId || null;
  await checkClient(data.clientId);
  if (Object.keys(data).length) await getDb().update(workspaces).set(data).where(eq(workspaces.id, id));
  return getWorkspace(id);
}

/** Sterge workspace-ul; Paginile raman, fara workspace. */
export async function deleteWorkspace(id: string) {
  if (!(await getWorkspace(id))) return;
  const db = getDb();
  await db.update(pages).set({ workspaceId: null }).where(eq(pages.workspaceId, id));
  await db.delete(workspaces).where(eq(workspaces.id, id));
}
