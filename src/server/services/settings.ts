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

function read<T>(key: string): T | null {
  const row = getDb().select().from(settings).where(eq(settings.key, key)).get();
  return (row?.value as T) ?? null;
}

function write(key: string, value: unknown) {
  getDb()
    .insert(settings)
    .values({ key, value, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: Date.now() } })
    .run();
}

export function getSchedulerRules(): GlobalRules {
  return { ...DEFAULT_GLOBAL_RULES, ...(read<Partial<GlobalRules>>("scheduler") ?? {}) };
}

export function updateSchedulerRules(input: z.input<typeof schedulerRulesInput>) {
  const data = schedulerRulesInput.parse(input);
  const next = { ...getSchedulerRules(), ...data };
  if (next.staggerMaxMinutes < next.staggerMinMinutes) next.staggerMaxMinutes = next.staggerMinMinutes;
  write("scheduler", next);
  return next;
}

/** Modul de publicare ales din interfata (null = se foloseste PUBLISHER_MODE din .env.local). */
export function getPublisherModeSetting(): "mock" | "live" | null {
  const v = read<string>("publisherMode");
  return v === "live" || v === "mock" ? v : null;
}

export function setPublisherMode(mode: "mock" | "live") {
  write("publisherMode", z.enum(["mock", "live"]).parse(mode));
}
