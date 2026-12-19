import { z } from "zod";
import { handle, ok, body } from "@/server/http";
import { assignPagesToWorkspace } from "@/server/services/pages";

const input = z.object({ pageIds: z.array(z.string()).min(1).max(500), workspaceId: z.string().nullable() });

/** POST { pageIds, workspaceId } -> muta Paginile in workspace (null = fara workspace). */
export async function POST(req: Request) {
  return handle(async () => {
    const b = input.parse(await body(req));
    return ok({ moved: await assignPagesToWorkspace(b.pageIds, b.workspaceId) });
  });
}
