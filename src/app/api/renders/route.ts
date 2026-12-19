import { handle, ok } from "@/server/http";
import { listRenders } from "@/server/services/renders";

export async function GET(req: Request) {
  return handle(() => {
    const p = new URL(req.url).searchParams;
    return ok(listRenders({ editId: p.get("editId") ?? undefined, limit: Number(p.get("limit") ?? 200) }));
  });
}
