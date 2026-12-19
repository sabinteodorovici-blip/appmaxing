import { handle, ok, body } from "@/server/http";
import { enqueueRenders } from "@/server/services/renders";

/** POST { pages: null | "all" | string[] }  null = un singur render master */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const b = await body<{ pages?: null | "all" | string[] }>(req);
    return ok(enqueueRenders((await params).id, b.pages ?? null), { status: 201 });
  });
}
