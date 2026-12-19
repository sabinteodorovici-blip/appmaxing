import "./env";
import { config } from "@/server/config";
import { getDb } from "@/server/db/client";
import { workLoop } from "@/server/jobs/runner";
import { pruneFinished } from "@/server/jobs/queue";
import { startScheduler } from "@/server/scheduler/tick";
import { publisherMode } from "@/server/publish";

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
startScheduler({ signal: ac.signal });
console.log(`[worker] scheduler pornit, publicare: ${publisherMode() === "live" ? "LIVE" : "mock (nimic nu iese din aplicatie)"}`);
workLoop({ concurrency: config.workerConcurrency, stopSignal: ac.signal }).then(() => process.exit(0));
