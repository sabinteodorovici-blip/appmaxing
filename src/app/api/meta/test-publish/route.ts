import { handle, ok, body } from "@/server/http";
import { testPublish } from "@/server/meta/test-publish";

/**
 * Publicare directa, fara scheduler, pentru testat conexiunea (ex. pe Paginile familiei).
 * { renderId, pageId?, caption?, draft? }  draft = Reel salvat ca ciorna pe Facebook (nu apare public).
 */
export async function POST(req: Request) {
  return handle(async () => ok(await testPublish(await body(req))));
}
