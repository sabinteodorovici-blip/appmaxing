import { handle, ok, err } from "@/server/http";
import { getEdit } from "@/server/services/edits";
import { listPages } from "@/server/services/pages";
import { variantFor } from "@/server/services/renders";

/** Previzualizare: ce parametri ar primi fiecare Pagina, fara sa randeze. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const edit = await getEdit((await params).id);
    if (!edit) return err("Edit inexistent", 404);
    const pages = await listPages(true);
    return ok(Promise.all(pages.map(async (p) => ({ page: { id: p.id, name: p.name, platform: p.platform }, params: await variantFor(edit, p) }))));
  });
}
