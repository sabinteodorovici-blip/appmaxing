import { handle, ok, body, err } from "@/server/http";
import { deleteWorkspace, getWorkspace, updateWorkspace } from "@/server/services/workspaces";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  return handle(async () => {
    const w = await getWorkspace((await params).id);
    return w ? ok(w) : err("Workspace not found", 404);
  });
}
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const w = await updateWorkspace((await params).id, await body(req));
    return w ? ok(w) : err("Workspace not found", 404);
  });
}
export async function DELETE(_req: Request, { params }: Ctx) {
  return handle(async () => {
    await deleteWorkspace((await params).id);
    return ok({ ok: true });
  });
}
