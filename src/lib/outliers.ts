/**
 * Detectia de "outlier": o postare care a facut mult peste media Paginii ei.
 * Strategia celor care fac bani din organic: cand un video iese peste medie, il "mulgi"
 * pe ACEEASI Pagina: cateva variatii (alt hook, alta taiere, oglindit) in zilele urmatoare,
 * plus o repostare dupa 2-3 zile. Logica e pura (fara baza de date) ca sa fie testabila.
 */

export type OutlierConfig = {
  enabled: boolean;
  /** Minim de vizualizari ca o postare sa conteze ca outlier, oricat de mica e media Paginii. */
  minViews: number;
  /** De cate ori peste mediana Paginii trebuie sa fie. */
  multiplier: number;
  /** Cate postari publicate anterior intra in mediana. */
  baselinePosts: number;
  /** Cel mai devreme dupa publicare la care judecam (vizualizarile cresc in primele ore). */
  minAgeHours: number;
  /** Cel mai tarziu dupa publicare la care mai dam boost. */
  maxAgeHours: number;
  /** Cate variatii noi ale aceluiasi clip se programeaza pe Pagina. */
  variations: number;
  /** Repostarea clipului dupa atatea zile de la publicarea outlier-ului (0 = fara repostare). */
  repostAfterDays: number;
};

export const DEFAULT_OUTLIER_CONFIG: OutlierConfig = {
  enabled: true,
  minViews: 3000,
  multiplier: 3,
  baselinePosts: 20,
  minAgeHours: 6,
  maxAgeHours: 72,
  variations: 3,
  repostAfterDays: 3,
};

export type PublishedTarget = { id: string; pageId: string; publishedAt: number; views: number | null };

export function median(values: number[]) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type Outlier = { targetId: string; pageId: string; views: number; baseline: number; ratio: number; publishedAt: number };

/**
 * Gaseste outlier-ele dintre postarile publicate. Mediana se calculeaza din postarile
 * publicate INAINTE de candidat pe aceeasi Pagina (max baselinePosts). O Pagina cu mai putin
 * de 3 postari anterioare foloseste doar pragul minViews x 2 (nu avem inca o medie).
 */
export function findOutliers(targets: PublishedTarget[], cfg: OutlierConfig, now: number, skip: Set<string> = new Set()): Outlier[] {
  const byPage = new Map<string, PublishedTarget[]>();
  for (const t of targets) {
    if (t.views == null) continue;
    const list = byPage.get(t.pageId) ?? [];
    list.push(t);
    byPage.set(t.pageId, list);
  }
  const out: Outlier[] = [];
  for (const [pageId, list] of byPage) {
    list.sort((a, b) => a.publishedAt - b.publishedAt);
    list.forEach((t, i) => {
      if (skip.has(t.id)) return;
      const ageH = (now - t.publishedAt) / 3_600_000;
      if (ageH < cfg.minAgeHours || ageH > cfg.maxAgeHours) return;
      const before = list.slice(Math.max(0, i - cfg.baselinePosts), i).map((x) => x.views ?? 0);
      const base = median(before);
      const views = t.views ?? 0;
      const threshold = before.length >= 3 ? Math.max(cfg.minViews, base * cfg.multiplier) : cfg.minViews * 2;
      if (views < threshold) return;
      out.push({ targetId: t.id, pageId, views, baseline: base, ratio: base > 0 ? views / base : Infinity, publishedAt: t.publishedAt });
    });
  }
  // Cel mai mare salt primul.
  return out.sort((a, b) => b.ratio - a.ratio || b.views - a.views);
}

/** Momentele la care se programeaza boost-ul: variatiile in zilele urmatoare, apoi repostarea. */
export function boostTimes(o: { publishedAt: number }, cfg: OutlierConfig, now: number) {
  const DAY = 86_400_000;
  const variations = Array.from({ length: cfg.variations }, (_, i) => now + (i * DAY) / 2 + 60 * 60_000);
  const repost = cfg.repostAfterDays > 0 ? Math.max(o.publishedAt + cfg.repostAfterDays * DAY, now + 12 * 3_600_000) : null;
  return { variations, repost };
}
