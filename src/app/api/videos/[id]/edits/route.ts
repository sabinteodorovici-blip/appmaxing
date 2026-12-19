import { handle, ok, body } from "@/server/http";
import { createEdit, editsForVideo } from "@/server/services/edits";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => ok((await editsForVideo((await params).id))));
}

export async function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const b = await body<{ templateId?: string }>(req);
    return ok(await createEdit((await params).id, b.templateId), { status: 201 });
  });
}
