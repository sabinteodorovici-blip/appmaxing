/**
 * Bucla scheduler-ului (ruleaza in worker la cateva secunde):
 *  1. programarile ratate de mult (Mac oprit, worker oprit) se reesaloneaza, nu se publica toate deodata;
 *  2. publicarile blocate se marcheaza ca esuate si se reprogrameaza;
 *  3. cel mult o postare pe tick intra in coada de publicare, cu pauza globala intre publicari.
 */
import { and, asc, eq, inArray, isNotNull, lte, lt, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { enqueue } from "../jobs/queue";
import { getSchedulerRules } from "../services/settings";
import { autoRescheduleTarget, refreshPostStatus } from "../services/posts";

const { postTargets, renders } = schema;

export const CATCHUP_MS = 30 * 60_000; // programari ratate cu mai mult de atat se reesaloneaza
export const STUCK_MS = 20 * 60_000;

export type TickResult = { dispatched: string | null; rescheduled: number; failed: number; waiting: number };

export async function schedulerTick(now = Date.now(), log: (m: string) => void = () => {}): Promise<TickResult> {
  const db = getDb();
  const res: TickResult = { dispatched: null, rescheduled: 0, failed: 0, waiting: 0 };

  // 1. Recuperare dupa pauza: le mutam pe rand, fiecare la urmatorul loc liber.
  const missed = await db
    .select()
    .from(postTargets)
    .where(and(eq(postTargets.status, "scheduled"), lt(postTargets.scheduledAt, now - CATCHUP_MS)))
    .orderBy(asc(postTargets.scheduledAt));
  for (const t of missed) {
    const at = await autoRescheduleTarget(t.id, now);
    await db.update(postTargets).set({ error: "Reprogramat automat: ora initiala a fost ratata (aplicatia era oprita)" }).where(eq(postTargets.id, t.id));
    log(`[scheduler] ${t.id} ratat, mutat la ${new Date(at).toISOString()}`);
    res.rescheduled++;
  }

  // 2. Publicari blocate (worker oprit in timpul publicarii).
  const stuck = await db
    .select()
    .from(postTargets)
    .where(and(eq(postTargets.status, "publishing"), lt(postTargets.startedAt, now - STUCK_MS)));
  for (const t of stuck) {
    await db.update(postTargets).set({ status: "failed", error: "Publicarea s-a intrerupt. Verifica pe Pagina inainte sa reincerci." }).where(eq(postTargets.id, t.id));
    await refreshPostStatus(t.postId);
    res.failed++;
  }

  // 3. Dispatch: o singura publicare activa si pauza globala intre doua publicari.
  const [active] = await db.select({ id: postTargets.id }).from(postTargets).where(eq(postTargets.status, "publishing")).limit(1);
  if (active) return res;
  const rules = await getSchedulerRules();
  const [lastRow] = await db
    .select({ t: sql<string | number | null>`max(${postTargets.startedAt})` })
    .from(postTargets)
    .where(and(isNotNull(postTargets.startedAt), inArray(postTargets.status, ["published", "publishing", "failed", "scheduled"])));
  // max() pe bigint vine ca text din Postgres.
  const last = lastRow?.t == null ? null : Number(lastRow.t);
  if (last && now - last < rules.globalGapMinutes * 60_000) return res;

  const due = await db
    .select({ target: postTargets, renderStatus: renders.status, renderError: renders.error, renderOutput: renders.outputPath })
    .from(postTargets)
    .leftJoin(renders, eq(postTargets.renderId, renders.id))
    .where(and(eq(postTargets.status, "scheduled"), lte(postTargets.scheduledAt, now)))
    .orderBy(asc(postTargets.scheduledAt))
    .limit(50);
  for (const { target: t, renderStatus, renderError, renderOutput } of due) {
    if (!t.renderId || renderStatus == null) {
      await fail(t.id, t.postId, "Randarea pentru aceasta Pagina lipseste (a fost stearsa?)");
      res.failed++;
      continue;
    }
    if (renderStatus === "error" || renderStatus === "canceled") {
      await fail(t.id, t.postId, `Randarea a esuat: ${renderError ?? renderStatus}. Apasa Reincearca ca s-o refac.`);
      res.failed++;
      continue;
    }
    if (renderStatus !== "done" || !renderOutput) {
      res.waiting++;
      continue; // se randeaza inca, o luam la urmatorul tick
    }
    await db
      .update(postTargets)
      .set({ status: "publishing", startedAt: now, attempts: t.attempts + 1, error: null })
      .where(eq(postTargets.id, t.id));
    await enqueue("publish", t.id, {}, 1);
    log(`[scheduler] publicare pornita: ${t.id}`);
    res.dispatched = t.id;
    break;
  }
  return res;
}

async function fail(id: string, postId: string, error: string) {
  await getDb().update(postTargets).set({ status: "failed", error }).where(eq(postTargets.id, id));
  await refreshPostStatus(postId);
}

/** Porneste bucla in worker. */
export function startScheduler(opts: { intervalMs?: number; signal?: AbortSignal; log?: (m: string) => void } = {}) {
  const log = opts.log ?? console.log;
  const run = () => {
    schedulerTick(Date.now(), log).catch((e) => log(`[scheduler] eroare: ${(e as Error).message}`));
  };
  run();
  const h = setInterval(run, opts.intervalMs ?? 15_000);
  opts.signal?.addEventListener("abort", () => clearInterval(h));
  return () => clearInterval(h);
}
