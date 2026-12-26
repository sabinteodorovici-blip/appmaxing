import { handle, ok, err } from "@/server/http";
import { getPage } from "@/server/services/pages";
import { runAutopilot } from "@/server/services/autopilot";

type Ctx = { params: Promise<{ id: string }> };

/** POST -> umple acum coada Paginii din rotatie (aceeasi logica pe care worker-ul o ruleaza la 5 minute). */
export async function POST(_: Request, { params }: Ctx) {
  return handle(async () => {
    const page = await getPage((await params).id);
    if (!page) return err("Page not found", 404);
    if (page.aiInfluencer) return err("This is an AI Influencer account. It uses its own autopilot.", 400);
    if (!page.autopilot) return err("Turn on Autopilot for this page first", 400);
    if (!page.active) return err("Posting is paused for this page", 400);
    const [r] = await runAutopilot({ pageId: page.id });
    if (r?.error) return err(r.error, 400);
    return ok(r ?? { added: 0 });
  });
}
