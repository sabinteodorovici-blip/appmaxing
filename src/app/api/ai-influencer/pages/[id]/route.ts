import { body, handle, ok } from "@/server/http";
import { aiPlan, updateAiPage } from "@/server/services/ai-influencer";

type Ctx = { params: Promise<{ id: string }> };

/** Planul de reluari al contului (doar admin; verificat in serviciu). */
export async function GET(_: Request, { params }: Ctx) {
  return handle(async () => ok(await aiPlan((await params).id)));
}

/** PATCH { aiInfluencer?, autopilot?, minViews?, countFrom?, mirror?, montage?, info?, sound? } */
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => ok(await updateAiPage((await params).id, await body(req))));
}
