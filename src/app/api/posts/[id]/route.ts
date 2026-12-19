import { handle, ok, body, err } from "@/server/http";
import { cancelPost, deletePost, getPost, updatePost } from "@/server/services/posts";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => {
    const p = getPost((await params).id);
    return p ? ok(p) : err("Postare inexistenta", 404);
  });
}
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => ok(updatePost((await params).id, await body(req))));
}
/** DELETE = anuleaza tot ce nu e publicat; ?hard=1 sterge si istoricul. */
export async function DELETE(req: Request, { params }: Ctx) {
  return handle(async () => {
    const id = (await params).id;
    if (new URL(req.url).searchParams.get("hard")) {
      deletePost(id);
      return ok({ ok: true });
    }
    return ok(cancelPost(id));
  });
}
