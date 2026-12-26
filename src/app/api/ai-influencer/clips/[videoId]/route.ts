import { body, handle, ok } from "@/server/http";
import { updateClipKit } from "@/server/services/ai-influencer";

type Ctx = { params: Promise<{ videoId: string }> };

/** PATCH: scrisul din imagine, varianta curata, subtitrari, informatii noi, descriere, sunet. */
export async function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => ok(await updateClipKit((await params).videoId, await body(req))));
}
