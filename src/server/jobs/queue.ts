import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import type { JobType } from "@/lib/types";

const { jobs } = schema;
export type Job = typeof jobs.$inferSelect;

export function enqueue(type: JobType, refId: string, payload: Record<string, unknown> = {}, priority = 5) {
  const db = getDb();
  const id = newId("job");
  db.insert(jobs).values({ id, type, refId, payload, priority }).run();
  return id;
}

/** Ia urmatorul job din coada, atomic (un singur worker il primeste). */
export function claimNext(types?: JobType[]): Job | null {
  const db = getDb();
  const typeFilter = types?.length ? `AND type IN (${types.map((t) => `'${t}'`).join(",")})` : "";
  const row = db.$client
    .prepare(
      `UPDATE jobs SET status='running', locked_at=?, attempts=attempts+1
       WHERE id = (SELECT id FROM jobs WHERE status='queued' ${typeFilter} ORDER BY priority ASC, created_at ASC LIMIT 1)
       RETURNING *`,
    )
    .get(Date.now()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return db.select().from(jobs).where(eq(jobs.id, row.id as string)).get() ?? null;
}

export function setProgress(id: string, progress: number) {
  getDb().update(jobs).set({ progress }).where(eq(jobs.id, id)).run();
}

export function finish(id: string) {
  getDb().update(jobs).set({ status: "done", progress: 1, finishedAt: Date.now(), error: null }).where(eq(jobs.id, id)).run();
}

export function fail(job: Job, error: string) {
  const retry = job.attempts < job.maxAttempts;
  getDb()
    .update(jobs)
    .set({ status: retry ? "queued" : "error", error, finishedAt: retry ? null : Date.now() })
    .where(eq(jobs.id, job.id))
    .run();
  return retry;
}

export function isCanceled(id: string) {
  const r = getDb().select({ s: jobs.status }).from(jobs).where(eq(jobs.id, id)).get();
  return r?.s === "canceled";
}

export function cancelByRef(refId: string) {
  getDb()
    .update(jobs)
    .set({ status: "canceled", finishedAt: Date.now() })
    .where(and(eq(jobs.refId, refId), inArray(jobs.status, ["queued", "running"])))
    .run();
}

/** La pornirea worker-ului: joburile ramase "running" dupa un crash revin in coada. */
export function recoverStale() {
  return getDb().update(jobs).set({ status: "queued", lockedAt: null }).where(eq(jobs.status, "running")).run().changes;
}

export function activeJobs() {
  return getDb()
    .select()
    .from(jobs)
    .where(inArray(jobs.status, ["queued", "running"]))
    .orderBy(jobs.priority, jobs.createdAt)
    .all();
}

export function recentJobs(limit = 50) {
  return getDb().select().from(jobs).orderBy(desc(jobs.createdAt)).limit(limit).all();
}

export function latestJobFor(refId: string, type: JobType) {
  return getDb()
    .select()
    .from(jobs)
    .where(and(eq(jobs.refId, refId), eq(jobs.type, type)))
    .orderBy(desc(jobs.createdAt))
    .limit(1)
    .get();
}

export function pruneFinished(olderThanMs = 7 * 86400_000) {
  getDb()
    .delete(jobs)
    .where(and(inArray(jobs.status, ["done", "canceled"]), sql`${jobs.finishedAt} < ${Date.now() - olderThanMs}`))
    .run();
}
