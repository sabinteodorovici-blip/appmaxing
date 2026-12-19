import { handle, ok, err } from "@/server/http";
import { calendar } from "@/server/services/posts";

export async function GET(req: Request) {
  return handle(async () => {
    const u = new URL(req.url).searchParams;
    const from = Number(u.get("from"));
    const to = Number(u.get("to"));
    if (!from || !to || to <= from || to - from > 100 * 86400_000) return err("Interval invalid");
    return ok(await calendar(from, to, u.get("pageId") ?? undefined));
  });
}
