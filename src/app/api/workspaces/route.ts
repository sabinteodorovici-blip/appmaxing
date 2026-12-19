import { handle, ok, body } from "@/server/http";
import { createWorkspace } from "@/server/services/workspaces";
import { workspaceStats } from "@/server/services/analytics";

export async function GET() {
  return handle(async () => ok(await workspaceStats()));
}
export async function POST(req: Request) {
  return handle(async () => ok(await createWorkspace(await body(req)), { status: 201 }));
}
