import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import type { JobType } from "@/lib/types";

const { jobs } = schema;
export type Job = typeof jobs.$inferSelect;

export async function enqueue(type: JobType, refId: string, payload: Record<string, unknown> = {}, priority = 5) {
  const id = newId("job");
  await getDb().insert(jobs).values({ id, type, refId, payload, priority });
  return id;
}

/**
 * Ia urmatorul job din coada, atomic: FOR UPDATE SKIP LOCKED garanteaza ca doi workeri
 * (ex. Mac-ul si un server) nu primesc niciodata acelasi job.
 */
export async function claimNext(types?: JobType[]): Promise<Job | null> {
  const db = getDb();
  const next = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.status, "queued"), types?.length ? inArray(jobs.type, types) : undefined))
    .orderBy(jobs.priority, jobs.createdAt)
    .limit(1)
    .for("update", { skipLocked: true });
  const [row] = await db
    .update(jobs)
    .set({ status: "running", lockedAt: Date.now(), attempts: sql`${jobs.attempts} + 1` })
    .where(inArray(jobs.id, next))
    .returning();
  return row ?? null;
}

export async function setProgress(id: string, progress: number) {
  await getDb().update(jobs).set({ progress, lockedAt: Date.now() }).where(eq(jobs.id, id));
}

export async function finish(id: string) {
  await getDb()
    .update(jobs)
    .set({ status: "done", progress: 1, finishedAt: Date.now(), error: null })
    .where(eq(jobs.id, id));
}

export async function fail(job: Job, error: string) {
  const retry = job.attempts < job.maxAttempts;
  await getDb()
    .update(jobs)
    .set({ status: retry ? "queued" : "error", error, finishedAt: retry ? null : Date.now() })
    .where(eq(jobs.id, job.id));
  return retry;
}

export async function isCanceled(id: string) {
  const [r] = await getDb().select({ s: jobs.status }).from(jobs).where(eq(jobs.id, id)).limit(1);
  return r?.s === "canceled";
}

export async function cancelByRef(refId: string) {
  await getDb()
    .update(jobs)
    .set({ status: "canceled", finishedAt: Date.now() })
    .where(and(eq(jobs.refId, refId), inArray(jobs.status, ["queued", "running"])));
}

/**
 * La pornirea worker-ului: joburile ramase "running" dupa un crash revin in coada.
 * Cu mai multi workeri, reluam doar joburile fara semn de viata de `staleMs`
 * (worker-ul actualizeaza locked_at la fiecare progres).
 */
export async function recoverStale(staleMs = 0) {
  const rows = await getDb()
    .update(jobs)
    .set({ status: "queued", lockedAt: null })
    .where(and(eq(jobs.status, "running"), staleMs ? lt(jobs.lockedAt, Date.now() - staleMs) : undefined))
    .returning({ id: jobs.id });
  return rows.length;
}

export async function activeJobs() {
  return getDb()
    .select()
    .from(jobs)
    .where(inArray(jobs.status, ["queued", "running"]))
    .orderBy(jobs.priority, jobs.createdAt);
}

export async function recentJobs(limit = 50) {
  return getDb().select().from(jobs).orderBy(desc(jobs.createdAt)).limit(limit);
}

export async function latestJobFor(refId: string, type: JobType) {
  const [row] = await getDb()
    .select()
    .from(jobs)
    .where(and(eq(jobs.refId, refId), eq(jobs.type, type)))
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  return row ?? null;
}

/** Sterge joburile terminate mai vechi de olderThanMs, in loturi mici (nu da statement timeout). */
export async function pruneFinished(olderThanMs = 7 * 86400_000, batch = 500) {
  const db = getDb();
  for (let i = 0; i < 200; i++) {
    const ids = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(inArray(jobs.status, ["done", "canceled"]), lt(jobs.finishedAt, Date.now() - olderThanMs)))
      .limit(batch);
    if (!ids.length) return;
    await db.delete(jobs).where(inArray(jobs.id, ids.map((r) => r.id)));
    if (ids.length < batch) return;
  }
}
