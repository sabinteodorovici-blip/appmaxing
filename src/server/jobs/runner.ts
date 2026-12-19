import { claimNext, fail, finish, isCanceled, recoverStale, setProgress, type Job } from "./queue";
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

export async function runJob(job: Job, log: (m: string) => void = console.log) {
  const ac = new AbortController();
  const watch = setInterval(() => {
    if (isCanceled(job.id)) ac.abort();
  }, 1000);
  const t0 = Date.now();
  log(`[job] ${job.type} ${job.refId} pornit (incercarea ${job.attempts})`);
  try {
    await handlers[job.type as JobType]({ job, signal: ac.signal, progress: (p) => setProgress(job.id, p) });
    if (!isCanceled(job.id)) finish(job.id);
    log(`[job] ${job.type} ${job.refId} gata in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) {
    if (ac.signal.aborted) {
      log(`[job] ${job.type} ${job.refId} anulat`);
    } else {
      const msg = (e as Error).message ?? String(e);
      // Erorile de configurare nu se repara la reincercare.
      const permanent = /nu a fost gasit|lipseste|nu are sunet|nesuportat|sters/.test(msg);
      const retried = permanent ? (fail({ ...job, attempts: job.maxAttempts }, msg), false) : fail(job, msg);
      log(`[job] ${job.type} ${job.refId} eroare${retried ? " (reincerc)" : ""}: ${msg}`);
    }
  } finally {
    clearInterval(watch);
  }
}

/** Bucla worker-ului: maxim `concurrency` joburi simultan; transcrierea ruleaza cate una. */
export async function workLoop(opts: { concurrency: number; stopSignal?: AbortSignal; log?: (m: string) => void }) {
  const log = opts.log ?? console.log;
  const recovered = recoverStale();
  if (recovered) log(`[worker] ${recovered} joburi reluate dupa oprire`);
  const running = new Set<Promise<void>>();
  let transcribing = 0;
  while (!opts.stopSignal?.aborted) {
    if (running.size < opts.concurrency) {
      const exclude: JobType[] = transcribing > 0 ? ["publish", "ingest", "render"] : ["publish", "ingest", "transcribe", "render"];
      const job = claimNext(exclude);
      if (job) {
        if (job.type === "transcribe") transcribing++;
        const p = runJob(job, log).finally(() => {
          if (job.type === "transcribe") transcribing--;
          running.delete(p);
        });
        running.add(p);
        continue;
      }
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  await Promise.all(running);
}
