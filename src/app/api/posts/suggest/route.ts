import { handle, ok, body } from "@/server/http";
import { suggestSlots } from "@/server/services/posts";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<{ pageIds?: string[] | "all"; startAt?: number }>(req);
    return ok(await suggestSlots(b.pageIds ?? "all", { startAt: b.startAt }));
  });
}
