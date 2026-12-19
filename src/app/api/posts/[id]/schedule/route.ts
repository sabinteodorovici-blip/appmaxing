import { handle, ok, body } from "@/server/http";
import { schedulePost, type ScheduleInput } from "@/server/services/posts";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  return handle(async () => ok(await schedulePost((await params).id, await body<ScheduleInput>(req))));
}
