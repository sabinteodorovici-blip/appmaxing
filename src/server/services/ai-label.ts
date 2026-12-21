import { and, eq, isNotNull, inArray } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { pageToken } from "../meta/accounts";
import { labelAiGenerated } from "../meta/reels";

/**
 * Pune eticheta "AI info" pe Reel-urile deja publicate prin API (FB + IG), ca sa redevina
 * eligibile la recomandari. Optional doar pentru anumite Pagini.
 */
const { pages, postTargets } = schema;

export async function labelPublishedAi(opts: { pageIds?: string[] } = {}) {
  const db = getDb();
  const conds = [eq(postTargets.status, "published"), isNotNull(postTargets.externalId)];
  if (opts.pageIds?.length) conds.push(inArray(postTargets.pageId, opts.pageIds));
  const rows = await db
    .select({ id: postTargets.id, externalId: postTargets.externalId, pageId: pages.id, pageName: pages.name, tokenEnc: pages.accessTokenEnc })
    .from(postTargets)
    .innerJoin(pages, eq(pages.id, postTargets.pageId))
    .where(and(...conds));

  const results: Array<{ targetId: string; page: string; externalId: string; ok: boolean; error?: string }> = [];
  for (const r of rows) {
    try {
      await labelAiGenerated(r.externalId!, pageToken({ accessTokenEnc: r.tokenEnc }));
      results.push({ targetId: r.id, page: r.pageName, externalId: r.externalId!, ok: true });
    } catch (e) {
      results.push({ targetId: r.id, page: r.pageName, externalId: r.externalId!, ok: false, error: (e as Error).message.slice(0, 300) });
    }
  }
  return { total: results.length, labeled: results.filter((r) => r.ok).length, results };
}
