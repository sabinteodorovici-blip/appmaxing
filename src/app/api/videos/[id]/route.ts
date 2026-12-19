import { handle, ok, err, body } from "@/server/http";
import { deleteVideo, getVideo, updateVideo } from "@/server/services/videos";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const v = await getVideo((await params).id);
    return v ? ok(v) : err("Video inexistent", 404);
  });
}

export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => ok(updateVideo((await params).id, await body(req))));
}

export async function DELETE(_: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteVideo((await params).id);
    return ok({ ok: true });
  });
}
