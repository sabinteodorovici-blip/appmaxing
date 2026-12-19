import { handle, ok } from "@/server/http";
import { activeJobs, recentJobs } from "@/server/jobs/queue";
import { workerStatus } from "@/server/jobs/heartbeat";

/** GET /api/jobs            -> joburile active
 *  GET /api/jobs?all=1      -> ultimele 100
 *  GET /api/jobs?worker=1   -> { jobs, worker } (indicatorul din header) */
export async function GET(req: Request) {
  return handle(async () => {
    const p = new URL(req.url).searchParams;
    if (p.get("worker")) {
      const [jobs, worker] = await Promise.all([activeJobs(), workerStatus()]);
      return ok({ jobs, worker });
    }
    return ok(p.get("all") ? recentJobs(100) : activeJobs());
  });
}
