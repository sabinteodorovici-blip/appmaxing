import { handle, ok, err } from "@/server/http";
import { getEdit } from "@/server/services/edits";
import { listPages } from "@/server/services/pages";
import { variantFor } from "@/server/services/renders";

/** Previzualizare: ce parametri ar primi fiecare Pagina, fara sa randeze. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const edit = getEdit((await params).id);
    if (!edit) return err("Edit inexistent", 404);
    return ok(listPages(true).map((p) => ({ page: { id: p.id, name: p.name, platform: p.platform }, params: variantFor(edit, p) })));
  });
}
