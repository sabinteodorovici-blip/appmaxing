import { z } from "zod";
import { handle, ok, body } from "@/server/http";
import { deletePages, restoreRemovedPages } from "@/server/services/pages";

const input = z.object({ pageIds: z.array(z.string()).min(1).max(500) });

/** POST { pageIds } -> elimina Paginile (nu revin la sincronizarea Meta). */
export async function POST(req: Request) {
  return handle(async () => {
    const b = input.parse(await body(req));
    return ok({ removed: await deletePages(b.pageIds) });
  });
}

/** DELETE -> Paginile eliminate pot reveni la urmatorul Refresh al contului Meta. */
export async function DELETE() {
  return handle(async () => {
    await restoreRemovedPages();
    return ok({ ok: true });
  });
}
