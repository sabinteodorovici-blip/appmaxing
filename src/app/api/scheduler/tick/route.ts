import { handle, ok } from "@/server/http";
import { schedulerTick } from "@/server/scheduler/tick";
import { queueStats } from "@/server/services/posts";

/** GET = starea cozii; POST = ruleaza un tick acum (util cand worker-ul e oprit, pentru test). */
export async function GET() {
  return handle(() => ok(queueStats()));
}
export async function POST() {
  return handle(() => ok(schedulerTick()));
}
