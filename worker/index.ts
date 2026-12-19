import "./env";
import { config } from "@/server/config";
import { closeDb, runMigrations } from "@/server/db/client";
import { workLoop } from "@/server/jobs/runner";
import { pruneFinished } from "@/server/jobs/queue";
import { expireOldRenderFiles } from "@/server/services/renders";
import { pruneCache } from "@/server/cache";
import { beat } from "@/server/jobs/heartbeat";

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
  await pruneFinished();
  const startedAt = Date.now();
  await beat(startedAt);
  console.log(
    `[worker] AppMaxing worker pornit, ${config.workerConcurrency} joburi simultan, encoder ${config.videoEncoder}, ` +
      `storage ${config.storageDriver}${config.storageDriver === "s3" ? ` (${config.s3.bucket})` : ""}`,
  );
  await workLoop({
    concurrency: config.workerConcurrency,
    stopSignal: ac.signal,
    periodic: [
      { name: "heartbeat", everyMs: 30_000, run: () => beat(startedAt) },
      { name: "prune-jobs", everyMs: 6 * 3600_000, run: () => pruneFinished() },
      { name: "expire-renders", everyMs: 6 * 3600_000, run: () => expireOldRenderFiles(config.renderRetentionDays) },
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
