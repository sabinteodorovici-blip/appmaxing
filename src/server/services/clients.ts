/** Clientii contului (ex. Sabin, Mama, Tata): etichete puse pe workspaces ca sa vezi ce e al cui. */
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { WORKSPACE_COLORS } from "@/lib/workspace-colors";
import { newId } from "@/lib/utils";
import { currentUid, ownedBy } from "../scope";

const { clients, workspaces } = schema;
export type Client = typeof clients.$inferSelect;

export const clientInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export async function listClients() {
  return getDb().select().from(clients).where(await ownedBy(clients.ownerId)).orderBy(asc(clients.createdAt), asc(clients.name));
}

export async function getClient(id: string) {
  const [row] = await getDb()
    .select()
    .from(clients)
    .where(and(eq(clients.id, id), await ownedBy(clients.ownerId)))
    .limit(1);
  return row ?? null;
}

/** Arunca daca clientul nu exista in contul curent (gol = fara client, e ok). */
export async function checkClient(id: string | null | undefined) {
  if (id && !(await getClient(id))) throw new Error("Client not found");
}

async function checkName(name: string, exceptId?: string) {
  const clash = (await listClients()).find((c) => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase());
  if (clash) throw new Error(`You already have a client named ${clash.name}`);
}

export async function createClient(raw: z.input<typeof clientInput>) {
  const data = clientInput.parse(raw);
  await checkName(data.name);
  const used = new Set((await listClients()).map((c) => c.color));
  const id = newId("cli");
  await getDb()
    .insert(clients)
    .values({ id, ownerId: await currentUid(), name: data.name, color: data.color ?? WORKSPACE_COLORS.find((c) => !used.has(c)) ?? WORKSPACE_COLORS[0] });
  return (await getClient(id))!;
}

export async function updateClient(id: string, raw: Partial<z.input<typeof clientInput>>) {
  if (!(await getClient(id))) return null;
  const data = clientInput.partial().parse(raw);
  if (data.name) await checkName(data.name, id);
  if (Object.keys(data).length) await getDb().update(clients).set(data).where(eq(clients.id, id));
  return getClient(id);
}

/** Sterge clientul; workspace-urile lui raman, fara client (cheia straina e "set null"). */
export async function deleteClient(id: string) {
  if (!(await getClient(id))) return;
  await getDb().delete(clients).where(eq(clients.id, id));
}

/** Pune mai multe workspaces la un client (null = fara client). Intoarce cate s-au schimbat. */
export async function assignWorkspacesToClient(workspaceIds: string[], clientId: string | null) {
  await checkClient(clientId);
  if (!workspaceIds.length) return 0;
  const rows = await getDb()
    .update(workspaces)
    .set({ clientId })
    .where(and(inArray(workspaces.id, workspaceIds), await ownedBy(workspaces.ownerId)))
    .returning({ id: workspaces.id });
  return rows.length;
}
