import { handle, ok, body } from "@/server/http";
import { suggest } from "@/server/services/ai";

export const maxDuration = 60;

/** POST { kind: "hook"|"description", examples[], product?, count? } -> { suggestions[] } */
export async function POST(req: Request) {
  return handle(async () => ok({ suggestions: await suggest(await body(req)) }));
}
