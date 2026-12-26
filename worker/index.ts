import "./env";
import { config } from "@/server/config";
import { closeDb, runMigrations } from "@/server/db/client";
import { workLoop } from "@/server/jobs/runner";
import { pruneFinished } from "@/server/jobs/queue";
import { expireOldRenderFiles } from "@/server/services/renders";
import { pruneCache } from "@/server/cache";
import { beat } from "@/server/jobs/heartbeat";
import { schedulerTick } from "@/server/scheduler/tick";
import { publisherMode } from "@/server/publish";
import { syncMetaStats } from "@/server/meta/stats";
import { runAutopilot } from "@/server/services/autopilot";
import { runOutlierBoost } from "@/server/services/outliers";
import { runAiInfluencer } from "@/server/services/ai-influencer";

const ac = new AbortController();
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    console.log("[worker] oprire...");
    ac.abort();
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

async function main() {
  if (process.env.WORKER_MIGRATE !== "false") await runMigrations();
  // Curatarea joburilor vechi nu trebuie sa opreasca worker-ul (ex. statement timeout in Postgres).
  await pruneFinished().catch((e) => console.error("[worker] curatarea joburilor vechi a esuat, continui:", (e as Error).message));
  const startedAt = Date.now();
  await beat(startedAt);
  console.log(
    `[worker] AppMaxing worker pornit, ${config.workerConcurrency} joburi simultan, encoder ${config.videoEncoder}, ` +
      `storage ${config.storageDriver}${config.storageDriver === "s3" ? ` (${config.s3.bucket})` : ""}`,
  );
  console.log(`[worker] scheduler pornit, publicare: ${(await publisherMode()) === "live" ? "LIVE" : "mock (nimic nu iese din aplicatie)"}`);
  await workLoop({
    concurrency: config.workerConcurrency,
    stopSignal: ac.signal,
    periodic: [
      { name: "heartbeat", everyMs: 30_000, run: () => beat(startedAt) },
      { name: "scheduler", everyMs: 15_000, run: () => schedulerTick(Date.now(), console.log) },
      { name: "autopilot", everyMs: 5 * 60_000, run: async () => void (await runAutopilot({ log: console.log })) },
      { name: "prune-jobs", everyMs: 6 * 3600_000, run: () => pruneFinished() },
      { name: "expire-renders", everyMs: 6 * 3600_000, run: () => expireOldRenderFiles(config.renderRetentionDays) },
      { name: "meta-stats", everyMs: 30 * 60_000, run: async () => void (await syncMetaStats({ maxAgeMs: 25 * 60_000, limit: 500 })) },
      // Split test automat: dupa ce s-au adus vizualizarile, outlier-ele primesc variatii pe aceeasi Pagina.
      { name: "outlier-boost", everyMs: 30 * 60_000, run: async () => void (await runOutlierBoost({ log: console.log })) },
      // Conturile AI Influencer: reluarea clipurilor care au prins, la 7 zile. Programeaza doar unde e pornit de admin.
      { name: "ai-influencer", everyMs: 30 * 60_000, run: async () => void (await runAiInfluencer({ log: console.log })) },
      { name: "prune-cache", everyMs: 6 * 3600_000, run: async () => pruneCache(config.cacheRetentionDays) },
    ],
  });
  await closeDb();
  process.exit(0);
}

main().catch((e) => {
  console.error("[worker] eroare la pornire:", e);
  process.exit(1);
});
