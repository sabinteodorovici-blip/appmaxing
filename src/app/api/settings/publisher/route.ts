import { handle, ok, body } from "@/server/http";
import { publisherMode } from "@/server/publish";
import { setPublisherMode } from "@/server/services/settings";

export async function GET() {
  return handle(() => ok({ mode: publisherMode() }));
}
export async function PATCH(req: Request) {
  return handle(async () => {
    const b = await body<{ mode: "mock" | "live" }>(req);
    setPublisherMode(b.mode);
    return ok({ mode: publisherMode() });
  });
}
