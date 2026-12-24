import { graphGet, graphGetAll } from "./graph";

export type ReelViews = { id: string; url: string; views: number | null; description: string | null; createdAt: number | null };

type RawReel = { id: string; description?: string; created_time?: string; views?: number };

/**
 * Cele mai noi reel-uri publicate ale Paginii cu views-urile lor, indiferent cum au fost postate.
 * `views` e aceeasi cifra ca pe Facebook (cu reluari); vine direct in lista, deci un singur apel la 50 de reel-uri.
 */
export async function listReelViews(pageExternalId: string, token: string, max = 50): Promise<ReelViews[]> {
  const rows = await graphGetAll<RawReel>(`${pageExternalId}/video_reels`, { fields: "id,description,created_time,views", limit: 50 }, token, max);
  return rows.map((r) => ({
    id: r.id,
    url: `https://www.facebook.com/reel/${r.id}`,
    views: typeof r.views === "number" ? r.views : null,
    description: r.description ?? null,
    createdAt: r.created_time ? Date.parse(r.created_time.replace(/\+0000$/, "Z")) || null : null,
  }));
}

/** Numele de acum al Paginii pe Facebook (null daca nu se poate citi). */
export async function livePageName(pageExternalId: string, token: string) {
  const r = await graphGet<{ name?: string }>(pageExternalId, { fields: "name" }, token).catch(() => null);
  return r?.name ?? null;
}
