import { handle, ok, body } from "@/server/http";
import { requireAdmin } from "@/server/services/users";
import { publisherMode } from "@/server/publish";
import { setPublisherMode } from "@/server/services/settings";

export async function GET() {
  return handle(async () => ok({ mode: (await publisherMode()) }));
}
export async function PATCH(req: Request) {
  return handle(async () => {
    await requireAdmin();
    const b = await body<{ mode: "mock" | "live" }>(req);
    await setPublisherMode(b.mode);
    return ok({ mode: (await publisherMode()) });
  });
}
