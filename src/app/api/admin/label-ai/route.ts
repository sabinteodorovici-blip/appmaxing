import { z } from "zod";
import { handle, ok, body } from "@/server/http";
import { requireAdmin } from "@/server/services/users";
import { labelPublishedAi } from "@/server/services/ai-label";

/** POST /api/admin/label-ai { pageIds? } -> pune eticheta AI pe Reel-urile deja publicate (doar admin). */
export async function POST(req: Request) {
  return handle(async () => {
    await requireAdmin();
    const b = z.object({ pageIds: z.array(z.string()).max(500).optional() }).parse(await body(req));
    return ok(await labelPublishedAi(b));
  });
}
export const maxDuration = 300;
