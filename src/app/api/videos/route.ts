import { handle, ok } from "@/server/http";
import { listVideos, type VideoFilter } from "@/server/services/videos";

export async function GET(req: Request) {
  return handle(() => {
    const p = new URL(req.url).searchParams;
    const f: VideoFilter = {
      q: p.get("q") ?? undefined,
      productId: p.get("productId") ?? undefined,
      source: p.get("source") ?? undefined,
      tag: p.get("tag") ?? undefined,
      status: (p.get("status") as VideoFilter["status"]) ?? undefined,
    };
    return ok(listVideos(f));
  });
}
