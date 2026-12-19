import { z } from "zod";
import { handle, ok, body, err } from "@/server/http";
import { assignContentToPages, pageContentList, setPageContent } from "@/server/services/content";
import { getPage } from "@/server/services/pages";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => ok(pageContentList((await params).id)));
}

/** POST { videoIds } -> aloca clipuri Paginii */
export async function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const id = (await params).id;
    if (!(await getPage(id))) return err("Page not found", 404);
    const { videoIds } = z.object({ videoIds: z.array(z.string()).min(1).max(500) }).parse(await body(req));
    return ok({ assigned: await assignContentToPages([id], videoIds) });
  });
}

/** PATCH { id, active?, remove? } -> porneste / opreste / scoate un clip */
export async function PATCH(req: Request) {
  return handle(async () => {
    const b = z.object({ id: z.string(), active: z.boolean().optional(), remove: z.boolean().optional() }).parse(await body(req));
    await setPageContent(b.id, b);
    return ok({ ok: true });
  });
}
