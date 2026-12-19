import { handle, ok, body } from "@/server/http";
import { requireAdmin } from "@/server/services/users";
import { getSchedulerRules, updateSchedulerRules } from "@/server/services/settings";

export async function GET() {
  return handle(async () => ok(await getSchedulerRules()));
}
export async function PATCH(req: Request) {
  return handle(async () => {
    await requireAdmin();
    return ok(await updateSchedulerRules(await body(req)));
  });
}
