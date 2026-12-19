import os from "node:os";
import { desc } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { config } from "../config";

const { workers } = schema;
/** Peste atat timp fara semn de viata, worker-ul e considerat oprit. */
export const WORKER_OFFLINE_MS = 90_000;

export function workerId() {
  return process.env.WORKER_NAME ?? os.hostname();
}

export async function beat(startedAt: number) {
  const now = Date.now();
  const info = { encoder: config.videoEncoder, concurrency: config.workerConcurrency, storage: config.storageDriver, platform: process.platform };
  await getDb()
    .insert(workers)
    .values({ id: workerId(), lastSeen: now, startedAt, info })
    .onConflictDoUpdate({ target: workers.id, set: { lastSeen: now, startedAt, info } });
}

export async function workerStatus() {
  const [w] = await getDb().select().from(workers).orderBy(desc(workers.lastSeen)).limit(1);
  if (!w) return { online: false, lastSeen: null as number | null, name: null as string | null };
  return { online: Date.now() - w.lastSeen < WORKER_OFFLINE_MS, lastSeen: w.lastSeen, name: w.id };
}
