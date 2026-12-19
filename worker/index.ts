import "./env";
import { config } from "@/server/config";
import { getDb } from "@/server/db/client";
import { workLoop } from "@/server/jobs/runner";
import { pruneFinished } from "@/server/jobs/queue";

const ac = new AbortController();
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    console.log("[worker] oprire...");
    ac.abort();
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

getDb();
pruneFinished();
console.log(`[worker] AppMaxing worker pornit, ${config.workerConcurrency} joburi simultan, encoder ${config.videoEncoder}`);
workLoop({ concurrency: config.workerConcurrency, stopSignal: ac.signal }).then(() => process.exit(0));
