import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { DEFAULT_GLOBAL_RULES, type GlobalRules } from "@/lib/schedule";

const { settings } = schema;

export const schedulerRulesInput = z
  .object({
    globalGapMinutes: z.number().int().min(0).max(240),
    staggerMinMinutes: z.number().int().min(0).max(720),
    staggerMaxMinutes: z.number().int().min(0).max(1440),
    gapJitterMinutes: z.number().int().min(0).max(600),
    horizonDays: z.number().int().min(1).max(365),
  })
  .partial();

export async function read<T>(key: string): Promise<T | null> {
  const [row] = await getDb().select().from(settings).where(eq(settings.key, key)).limit(1);
  return (row?.value as T) ?? null;
}

export async function write(key: string, value: unknown) {
  await getDb()
    .insert(settings)
    .values({ key, value, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: Date.now() } });
}

export async function getSchedulerRules(): Promise<GlobalRules> {
  return { ...DEFAULT_GLOBAL_RULES, ...((await read<Partial<GlobalRules>>("scheduler")) ?? {}) };
}

export async function updateSchedulerRules(input: z.input<typeof schedulerRulesInput>) {
  const data = schedulerRulesInput.parse(input);
  const next = { ...(await getSchedulerRules()), ...data };
  if (next.staggerMaxMinutes < next.staggerMinMinutes) next.staggerMaxMinutes = next.staggerMinMinutes;
  await write("scheduler", next);
  return next;
}

/** Modul de publicare ales din interfata (null = se foloseste PUBLISHER_MODE din .env.local). */
export async function getPublisherModeSetting(): Promise<"mock" | "live" | null> {
  const v = await read<string>("publisherMode");
  return v === "live" || v === "mock" ? v : null;
}

export async function setPublisherMode(mode: "mock" | "live") {
  await write("publisherMode", z.enum(["mock", "live"]).parse(mode));
}

// ---------- Pagini eliminate ----------
// O Pagina conectata si apoi eliminata nu trebuie readaugata la urmatoarea sincronizare Meta.

const removedKey = (ownerId: string | null) => `removedPages:${ownerId ?? "system"}`;
export const removedRef = (platform: string, externalId: string) => `${platform}:${externalId}`;

export async function getRemovedPages(ownerId: string | null): Promise<string[]> {
  return (await read<string[]>(removedKey(ownerId))) ?? [];
}

export async function addRemovedPages(ownerId: string | null, refs: string[]) {
  if (!refs.length) return;
  const cur = await getRemovedPages(ownerId);
  await write(removedKey(ownerId), [...new Set([...cur, ...refs])]);
}

/** Conectarea explicita a unui cont eliminat il aduce inapoi. */
export async function dropRemovedPage(ownerId: string | null, ref: string) {
  const cur = await getRemovedPages(ownerId);
  if (cur.includes(ref)) await write(removedKey(ownerId), cur.filter((r) => r !== ref));
}

export async function clearRemovedPages(ownerId: string | null) {
  await write(removedKey(ownerId), []);
}
