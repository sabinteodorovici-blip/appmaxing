/**
 * Butonul Resync: ia tot din Meta acum (nume, poza, urmaritori, views, reel-uri), corecteaza ce e diferit
 * si spune ce s-a schimbat si ce n-a putut fi citit. Merge la fel pentru Paginile Facebook si conturile Instagram.
 */
import { and } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { ownedBy } from "../scope";
import { hiddenFilter } from "../vault";
import { listAccounts, syncAccount } from "./accounts";
import { syncMetaStats, type PageCheck } from "./stats";

const { pages } = schema;

export type ResyncResult = {
  checked: number;
  pages: Array<PageCheck & { isNew: boolean }>;
  /** Login-uri Meta care n-au raspuns (Paginile lor nu pot fi verificate). */
  accountErrors: Array<{ name: string; error: string }>;
};

export async function resyncMeta(opts: { pageId?: string } = {}): Promise<ResyncResult> {
  const db = getDb();
  const all = async () => db.select().from(pages).where(and(await ownedBy(pages.ownerId), await hiddenFilter(pages.hidden)));
  const beforeRows = await all();
  const before = new Map(beforeRows.map((p) => [p.id, p]));
  const only = opts.pageId ? before.get(opts.pageId) : null;
  if (opts.pageId && !only) throw Object.assign(new Error("Page not found"), { status: 404 });

  // Intai conturile: aduc token-uri proaspete, Pagini noi si pe cele la care s-a pierdut accesul.
  const accountErrors: ResyncResult["accountErrors"] = [];
  for (const a of await listAccounts()) {
    if (only && only.metaAccountId !== a.id) continue;
    try {
      await syncAccount(a.id);
    } catch (e) {
      accountErrors.push({ name: a.label ?? a.name, error: (e as Error).message.slice(0, 300) });
    }
  }

  const { checks } = await syncMetaStats({ maxAgeMs: 0, limit: 300, pageId: opts.pageId, before });
  // Paginile ascunse se actualizeaza si ele, dar nu apar in raspuns cat timp seiful e incuiat.
  const visible = new Set((await all()).map((p) => p.id));
  const list = checks.filter((c) => visible.has(c.pageId)).map((c) => ({ ...c, isNew: !before.has(c.pageId) }));
  return { checked: list.length, pages: list, accountErrors };
}
