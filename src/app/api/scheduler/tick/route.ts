import { handle, ok } from "@/server/http";
import { schedulerTick } from "@/server/scheduler/tick";
import { queueStats } from "@/server/services/posts";
import { requireAdmin } from "@/server/services/users";
import { runAs } from "@/server/scope";
import { runAutopilot } from "@/server/services/autopilot";

/** GET = starea cozii contului; POST = ruleaza un tick acum pentru toti (doar admin, util cand worker-ul e oprit). */
export async function GET() {
  return handle(async () => ok(await queueStats()));
}
export async function POST() {
  return handle(async () => {
    await requireAdmin();
    return ok(await runAs(null, async () => ({ ...(await schedulerTick()), autopilot: await runAutopilot() })));
  });
}
