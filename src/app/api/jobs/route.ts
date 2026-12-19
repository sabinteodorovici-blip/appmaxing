import { handle, ok } from "@/server/http";
import { activeJobs, recentJobs } from "@/server/jobs/queue";

export async function GET(req: Request) {
  return handle(() => {
    const all = new URL(req.url).searchParams.get("all");
    return ok(all ? recentJobs(100) : activeJobs());
  });
}
