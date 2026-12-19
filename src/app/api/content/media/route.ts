import { z } from "zod";
import { handle, ok, body } from "@/server/http";
import { assignContentToPages, assignVideosToWorkspace } from "@/server/services/content";

const input = z.object({
  videoIds: z.array(z.string()).min(1).max(500),
  workspaceId: z.string().nullable().optional(), // undefined = nu muta
  pageIds: z.array(z.string()).max(500).optional(), // aloca clipurile acestor Pagini
});

/** POST /api/content/media { videoIds, workspaceId?, pageIds? } */
export async function POST(req: Request) {
  return handle(async () => {
    const b = input.parse(await body(req));
    const moved = b.workspaceId !== undefined ? await assignVideosToWorkspace(b.videoIds, b.workspaceId) : 0;
    const assigned = b.pageIds?.length ? await assignContentToPages(b.pageIds, b.videoIds) : 0;
    return ok({ moved, assigned });
  });
}
