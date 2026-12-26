/** Cat de mult din Pagina acopera lista de reel-uri adusa din Meta. */
export type ReelsSnapshot = { count: number; oldest: number | null; at: number };

/** Cate reel-uri aducem cel mult de pe o Pagina. */
export const MAX_REELS = 100;
/** O postare foarte noua poate sa lipseasca inca din lista Meta. */
const SETTLE_MS = 3600_000;

/**
 * O postare publicata care lipseste din lista nu mai e pe Pagina (stearsa sau arhivata, ex. la un rebranding).
 * Doar daca lista ajunge sigur pana la data ei; altfel nu putem sti.
 */
export function isGone(publishedAt: number | null, inList: boolean, snap: ReelsSnapshot | undefined) {
  if (inList || !publishedAt || !snap?.count) return false;
  const covered = snap.count < MAX_REELS || (snap.oldest != null && publishedAt >= snap.oldest);
  return covered && publishedAt < snap.at - SETTLE_MS;
}
