import { claimNext, fail, finish, isCanceled, recoverStale, setProgress, type Job } from "./queue";
import { getDb, schema } from "../db/client";
import { eq } from "drizzle-orm";
import { handleIngest } from "./handlers/ingest";
import { handleTranscribe } from "./handlers/transcribe";
import { handleRender } from "./handlers/render";
import { handlePublish } from "./handlers/publish";
import type { JobContext } from "./handlers/types";
import type { JobType } from "@/lib/types";

const handlers: Record<JobType, (ctx: JobContext) => Promise<void>> = {
  ingest: handleIngest,
  transcribe: handleTranscribe,
  render: handleRender,
  publish: handlePublish,
};

/** Un job "running" fara semn de viata de atata timp e considerat abandonat (worker oprit brusc). */
export const STALE_MS = 3 * 60_000;

export async function runJob(job: Job, log: (m: string) => void = console.log) {
  const ac = new AbortController();
  let beat = 0;
  // Verifica anularea si tine jobul "viu" (locked_at), ca alt worker sa nu-l preia.
  const watch = setInterval(async () => {
    try {
      if (await isCanceled(job.id)) ac.abort();
      if (++beat % 15 === 0) await getDb().update(schema.jobs).set({ lockedAt: Date.now() }).where(eq(schema.jobs.id, job.id));
    } catch {
      /* conexiune pierduta temporar: reincercam la urmatoarea bataie */
    }
  }, 2000);
  const t0 = Date.now();
  let lastProgress = 0;
  const progress = (p: number) => {
    // Nu trimitem la baza fiecare procent: o data la ~2 secunde.
    if (Date.now() - lastProgress < 2000 && p < 1) return;
    lastProgress = Date.now();
    setProgress(job.id, p).catch(() => {});
  };
  log(`[job] ${job.type} ${job.refId} pornit (incercarea ${job.attempts})`);
  try {
    const handler = handlers[job.type as JobType];
    if (!handler) throw new Error(`Tip de job necunoscut: ${job.type}`);
    await handler({ job, signal: ac.signal, progress });
    if (!(await isCanceled(job.id))) await finish(job.id);
    log(`[job] ${job.type} ${job.refId} gata in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) {
    if (ac.signal.aborted) {
      log(`[job] ${job.type} ${job.refId} anulat`);
    } else {
      const msg = (e as Error).message ?? String(e);
      // Erorile de configurare nu se repara la reincercare.
      const permanent = /not found|missing|no audio|unsupported|deleted|unknown|nu a fost gasit|lipseste|nu are sunet|nesuportat|sters|necunoscut/i.test(msg);
      const retried = permanent ? (await fail({ ...job, attempts: job.maxAttempts }, msg), false) : await fail(job, msg);
      log(`[job] ${job.type} ${job.refId} eroare${retried ? " (reincerc)" : ""}: ${msg}`);
    }
  } finally {
    clearInterval(watch);
  }
}

/** Sarcini periodice ale worker-ului (ex. scheduler-ul de postari), rulate in bucla. */
export type PeriodicTask = { name: string; everyMs: number; run: () => Promise<unknown> };

/** Bucla worker-ului: maxim `concurrency` joburi simultan; transcrierea ruleaza cate una. */
export async function workLoop(opts: {
  concurrency: number;
  stopSignal?: AbortSignal;
  log?: (m: string) => void;
  pollMs?: number;
  periodic?: PeriodicTask[];
}) {
  const log = opts.log ?? console.log;
  const recovered = await recoverStale(STALE_MS);
  if (recovered) log(`[worker] ${recovered} joburi reluate dupa oprire`);
  const running = new Set<Promise<void>>();
  const lastRun = new Map<string, number>();
  let transcribing = 0;
  let idle = 0;
  while (!opts.stopSignal?.aborted) {
    for (const t of [{ name: "recover", everyMs: 60_000, run: () => recoverStale(STALE_MS) }, ...(opts.periodic ?? [])]) {
      if (Date.now() - (lastRun.get(t.name) ?? 0) < t.everyMs) continue;
      lastRun.set(t.name, Date.now());
      t.run().catch((e) => log(`[worker] ${t.name}: ${(e as Error).message}`));
    }
    if (running.size < opts.concurrency) {
      const types: JobType[] = transcribing > 0 ? ["publish", "ingest", "render"] : ["publish", "ingest", "transcribe", "render"];
      let job: Job | null = null;
      try {
        job = await claimNext(types);
      } catch (e) {
        log(`[worker] nu ma pot conecta la baza de date: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      if (job) {
        idle = 0;
        if (job.type === "transcribe") transcribing++;
        const p = runJob(job, log).finally(() => {
          if (job.type === "transcribe") transcribing--;
          running.delete(p);
        });
        running.add(p);
        continue;
      }
    }
    // Cand nu e nimic de facut, intrebam mai rar (economisim conexiuni la Supabase).
    idle++;
    const wait = opts.pollMs ?? (idle > 30 ? 3000 : 1000);
    await new Promise((r) => setTimeout(r, wait));
  }
  await Promise.all(running);
}
