/**
 * Split test automat pe outlier-e.
 * Cand o postare publicata face mult peste mediana Paginii ei (vezi src/lib/outliers.ts),
 * programam pe ACEEASI Pagina cateva variatii ale aceluiasi clip (variantele se genereaza
 * diferit la fiecare randare: alt hook din pool, alta taiere, uneori oglindit) si o repostare
 * dupa cateva zile. Pe Paginile cu autopilot facem loc anuland cele mai apropiate postari
 * obisnuite din coada, ca sa nu depasim postsPerDay.
 */
import { and, asc, eq, gt, gte, inArray, isNotNull, not, like } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { runAs } from "../scope";
import { boostTimes, DEFAULT_OUTLIER_CONFIG, findOutliers, type Outlier, type OutlierConfig } from "@/lib/outliers";
import { cancelTarget, createPost } from "./posts";
import { read, write } from "./settings";

const { postTargets, posts, pages } = schema;
const CONFIG_KEY = "outliers";
const BOOSTED_KEY = "outliers:boosted";
export const SPLIT_PREFIX = "[Split] ";
export const REPOST_PREFIX = "[Repost] ";

export async function getOutlierConfig(): Promise<OutlierConfig> {
  return { ...DEFAULT_OUTLIER_CONFIG, ...((await read<Partial<OutlierConfig>>(CONFIG_KEY)) ?? {}) };
}

export async function updateOutlierConfig(patch: Partial<OutlierConfig>) {
  const next = { ...(await getOutlierConfig()), ...patch };
  await write(CONFIG_KEY, next);
  return next;
}

async function boostedIds() {
  return new Set((await read<string[]>(BOOSTED_KEY)) ?? []);
}

async function markBoosted(ids: string[]) {
  const cur = [...(await boostedIds()), ...ids];
  await write(BOOSTED_KEY, cur.slice(-1000));
}

export type BoostResult = Outlier & { pageName: string; added: number; canceled: number; error?: string };

/** Detecteaza outlier-ele si programeaza variatiile. Ruleaza in worker (sistem) dupa sincronizarea statisticilor. */
export async function runOutlierBoost(opts: { now?: number; dryRun?: boolean; log?: (m: string) => void } = {}): Promise<BoostResult[]> {
  const now = opts.now ?? Date.now();
  const log = opts.log ?? (() => {});
  const cfg = await getOutlierConfig();
  if (!cfg.enabled && !opts.dryRun) return [];
  const db = getDb();
  const since = now - 21 * 86_400_000;
  const rows = await db
    .select({ id: postTargets.id, pageId: postTargets.pageId, publishedAt: postTargets.publishedAt, views: postTargets.views, title: posts.title })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .innerJoin(pages, eq(postTargets.pageId, pages.id))
    .where(and(eq(postTargets.status, "published"), isNotNull(postTargets.publishedAt), gte(postTargets.publishedAt, since), eq(pages.active, true), eq(pages.aiInfluencer, false)));
  const skip = await boostedIds();
  // Variatiile si repostarile noastre nu declanseaza la randul lor alt boost (evitam bucla).
  for (const r of rows) if (r.title.startsWith(SPLIT_PREFIX) || r.title.startsWith(REPOST_PREFIX)) skip.add(r.id);
  const found = findOutliers(
    rows.map((r) => ({ id: r.id, pageId: r.pageId, publishedAt: r.publishedAt!, views: r.views })),
    cfg,
    now,
    skip,
  );
  const out: BoostResult[] = [];
  for (const o of found) {
    const [t] = await db
      .select({ editId: posts.editId, title: posts.title, ownerId: postTargets.ownerId, pageName: pages.name, autopilot: pages.autopilot })
      .from(postTargets)
      .innerJoin(posts, eq(postTargets.postId, posts.id))
      .innerJoin(pages, eq(postTargets.pageId, pages.id))
      .where(eq(postTargets.id, o.targetId))
      .limit(1);
    const res: BoostResult = { ...o, pageName: t?.pageName ?? o.pageId, added: 0, canceled: 0 };
    out.push(res);
    if (!t?.editId) {
      res.error = "the original edit was deleted";
      continue;
    }
    if (opts.dryRun) continue;
    try {
      const { variations, repost } = boostTimes(o, cfg, now);
      await runAs(t.ownerId, async () => {
        if (t.autopilot) res.canceled = await makeRoom(o.pageId, variations.length, now);
        for (const at of variations) {
          await createPost({ editId: t.editId!, pageIds: [o.pageId], schedule: { mode: "auto", startAt: at }, title: `${SPLIT_PREFIX}${t.title}`.slice(0, 200) });
          res.added++;
        }
        if (repost != null) {
          await createPost({ editId: t.editId!, pageIds: [o.pageId], schedule: { mode: "auto", startAt: repost }, title: `${REPOST_PREFIX}${t.title}`.slice(0, 200) });
          res.added++;
        }
      });
      log(`[outliers] ${res.pageName}: "${t.title}" ${o.views} views (mediana ${Math.round(o.baseline)}) => +${res.added} postari, ${res.canceled} anulate`);
    } catch (e) {
      res.error = (e as Error).message;
      log(`[outliers] ${res.pageName}: ${res.error}`);
    }
    // Marcat chiar si la eroare, ca sa nu reincercam la fiecare rulare.
    await markBoosted([o.targetId]);
  }
  return out;
}

/** Anuleaza cele mai apropiate postari obisnuite (nu variatii) din coada Paginii, ca sa ramana loc in postsPerDay. */
async function makeRoom(pageId: string, n: number, now: number) {
  if (n <= 0) return 0;
  const list = await getDb()
    .select({ id: postTargets.id })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .where(
      and(
        eq(postTargets.pageId, pageId),
        inArray(postTargets.status, ["scheduled"]),
        gt(postTargets.scheduledAt, now + 2 * 3_600_000),
        not(like(posts.title, `${SPLIT_PREFIX}%`)),
        not(like(posts.title, `${REPOST_PREFIX}%`)),
      ),
    )
    .orderBy(asc(postTargets.scheduledAt))
    .limit(n);
  for (const r of list) await cancelTarget(r.id);
  return list.length;
}
