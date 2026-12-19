import { handle, ok, body } from "@/server/http";
import { getSchedulerRules, updateSchedulerRules } from "@/server/services/settings";

export async function GET() {
  return handle(() => ok(getSchedulerRules()));
}
export async function PATCH(req: Request) {
  return handle(async () => ok(updateSchedulerRules(await body(req))));
}
