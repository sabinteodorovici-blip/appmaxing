/**
 * Continutul pe workspace: clipuri (media), text overlays (hook-uri) si descrieri de postare.
 * - account overlay: pe workspace, pentru Paginile din pageIds (gol = toate Paginile workspace-ului)
 * - content overlay: fixat pe un clip (videoId), are prioritate la randare
 * - descriere: caption-ul postarii, ales automat cand compui o postare fara text
 * Plus continutul alocat fiecarei Pagini (page_content), cu pornit / oprit.
 */
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import { hash32 } from "@/lib/variant";
import { currentUid, ownedBy } from "../scope";
import type { Page } from "./pages";

const { textOverlays, postDescriptions, pageContent, videos, pages, workspaces } = schema;
export type TextOverlay = typeof textOverlays.$inferSelect;
export type PostDescription = typeof postDescriptions.$inferSelect;

const tagList = z.array(z.string().trim().min(1).max(40)).max(20).default([]);

async function checkWorkspace(id: string | null | undefined) {
  if (!id) return;
  const [w] = await getDb()
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.id, id), await ownedBy(workspaces.ownerId)))
    .limit(1);
  if (!w) throw new Error("Workspace not found");
}

async function ownVideoIds(ids: string[]) {
  if (!ids.length) return [];
  const rows = await getDb()
    .select({ id: videos.id })
    .from(videos)
    .where(and(inArray(videos.id, ids), await ownedBy(videos.ownerId)));
  return rows.map((r) => r.id);
}

async function ownPageIds(ids: string[]) {
  if (!ids.length) return [];
  const rows = await getDb()
    .select({ id: pages.id })
    .from(pages)
    .where(and(inArray(pages.id, ids), await ownedBy(pages.ownerId)));
  return rows.map((r) => r.id);
}

/** Imparte un text lipit (un overlay pe linie) in texte separate. */
export function splitLines(raw: string) {
  return [...new Set(raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))];
}

/* ------------------------------------------------------------- overlays */

export const overlayInput = z.object({
  workspaceId: z.string().nullish(),
  videoIds: z.array(z.string()).max(500).optional(), // content overlays: aceleasi texte pe fiecare clip
  texts: z.array(z.string().trim().min(1).max(200)).min(1).max(200),
  tags: tagList,
  pageIds: z.array(z.string()).max(500).default([]),
});

export async function listOverlays(opts: { workspaceId?: string | null; kind?: "account" | "content"; videoId?: string } = {}) {
  return getDb()
    .select()
    .from(textOverlays)
    .where(
      and(
        await ownedBy(textOverlays.ownerId),
        opts.workspaceId ? eq(textOverlays.workspaceId, opts.workspaceId) : undefined,
        opts.workspaceId === null ? isNull(textOverlays.workspaceId) : undefined,
        opts.kind === "account" ? isNull(textOverlays.videoId) : undefined,
        opts.kind === "content" ? sql`${textOverlays.videoId} is not null` : undefined,
        opts.videoId ? eq(textOverlays.videoId, opts.videoId) : undefined,
      ),
    )
    .orderBy(desc(textOverlays.createdAt));
}

export async function createOverlays(raw: z.input<typeof overlayInput>) {
  const d = overlayInput.parse(raw);
  await checkWorkspace(d.workspaceId);
  const uid = await currentUid();
  const pageIds = await ownPageIds(d.pageIds);
  const videoIds = d.videoIds?.length ? await ownVideoIds(d.videoIds) : [null];
  if (d.videoIds?.length && !videoIds.length) throw new Error("Video not found");
  const rows = videoIds.flatMap((videoId) =>
    d.texts.map((text) => ({ id: newId("ovl"), ownerId: uid, workspaceId: d.workspaceId ?? null, videoId, text, tags: d.tags, pageIds })),
  );
  if (rows.length) await getDb().insert(textOverlays).values(rows);
  return rows.length;
}

export const overlayUpdate = z.object({
  text: z.string().trim().min(1).max(200).optional(),
  tags: tagList.optional(),
  pageIds: z.array(z.string()).max(500).optional(),
  active: z.boolean().optional(),
});

export async function updateOverlay(id: string, raw: z.input<typeof overlayUpdate>) {
  const d = overlayUpdate.parse(raw);
  const patch: Partial<TextOverlay> = { ...d };
  if (d.pageIds) patch.pageIds = await ownPageIds(d.pageIds);
  await getDb()
    .update(textOverlays)
    .set(patch)
    .where(and(eq(textOverlays.id, id), await ownedBy(textOverlays.ownerId)));
}

export async function deleteOverlays(ids: string[]) {
  if (!ids.length) return;
  await getDb()
    .delete(textOverlays)
    .where(and(inArray(textOverlays.id, ids), await ownedBy(textOverlays.ownerId)));
}

/* ---------------------------------------------------------- descriptions */

export const descriptionInput = z.object({
  workspaceId: z.string().nullish(),
  texts: z.array(z.string().trim().min(1).max(2200)).min(1).max(100),
  tags: tagList,
  pageIds: z.array(z.string()).max(500).default([]),
});

export async function listDescriptions(opts: { workspaceId?: string | null } = {}) {
  return getDb()
    .select()
    .from(postDescriptions)
    .where(
      and(
        await ownedBy(postDescriptions.ownerId),
        opts.workspaceId ? eq(postDescriptions.workspaceId, opts.workspaceId) : undefined,
        opts.workspaceId === null ? isNull(postDescriptions.workspaceId) : undefined,
      ),
    )
    .orderBy(desc(postDescriptions.createdAt));
}

export async function createDescriptions(raw: z.input<typeof descriptionInput>) {
  const d = descriptionInput.parse(raw);
  await checkWorkspace(d.workspaceId);
  const uid = await currentUid();
  const pageIds = await ownPageIds(d.pageIds);
  const rows = d.texts.map((text) => ({ id: newId("dsc"), ownerId: uid, workspaceId: d.workspaceId ?? null, text, tags: d.tags, pageIds }));
  await getDb().insert(postDescriptions).values(rows);
  return rows.length;
}

export const descriptionUpdate = z.object({
  text: z.string().trim().min(1).max(2200).optional(),
  tags: tagList.optional(),
  pageIds: z.array(z.string()).max(500).optional(),
  active: z.boolean().optional(),
});

export async function updateDescription(id: string, raw: z.input<typeof descriptionUpdate>) {
  const d = descriptionUpdate.parse(raw);
  const patch: Partial<PostDescription> = { ...d };
  if (d.pageIds) patch.pageIds = await ownPageIds(d.pageIds);
  await getDb()
    .update(postDescriptions)
    .set(patch)
    .where(and(eq(postDescriptions.id, id), await ownedBy(postDescriptions.ownerId)));
}

export async function deleteDescriptions(ids: string[]) {
  if (!ids.length) return;
  await getDb()
    .delete(postDescriptions)
    .where(and(inArray(postDescriptions.id, ids), await ownedBy(postDescriptions.ownerId)));
}

/* ------------------------------------------------- folosite la randare/postare */

const forPage = (row: { pageIds: string[] }, pageId: string) => row.pageIds.length === 0 || row.pageIds.includes(pageId);

/**
 * Textele pe care le poate lua hook-ul pentru (Pagina, clip): content overlays ale clipului
 * si account overlays ale workspace-ului Paginii. Ruleaza si in worker (sistem), deci filtreaza dupa proprietarul Paginii.
 */
export async function overlaysFor(page: Pick<Page, "id" | "workspaceId" | "ownerId">, videoId: string) {
  const db = getDb();
  const own = page.ownerId ? eq(textOverlays.ownerId, page.ownerId) : isNull(textOverlays.ownerId);
  const content = await db
    .select({ id: textOverlays.id, text: textOverlays.text, pageIds: textOverlays.pageIds })
    .from(textOverlays)
    .where(and(own, eq(textOverlays.videoId, videoId), eq(textOverlays.active, true)));
  const account = page.workspaceId
    ? await db
        .select({ id: textOverlays.id, text: textOverlays.text, pageIds: textOverlays.pageIds })
        .from(textOverlays)
        .where(and(own, eq(textOverlays.workspaceId, page.workspaceId), isNull(textOverlays.videoId), eq(textOverlays.active, true)))
    : [];
  return {
    content: content.filter((r) => forPage(r, page.id)),
    account: account.filter((r) => forPage(r, page.id)),
  };
}

/** Numara folosirea unui overlay (dupa textul ales la randare). */
export async function countOverlayUse(ids: string[]) {
  if (!ids.length) return;
  await getDb()
    .update(textOverlays)
    .set({ uses: sql`${textOverlays.uses} + 1` })
    .where(inArray(textOverlays.id, ids));
}

/**
 * Descrierea aleasa pentru fiecare Pagina (din workspace-ul ei), determinist dupa seed.
 * Paginile fara descrieri nu apar in rezultat.
 */
export async function pickDescriptions(list: Array<Pick<Page, "id" | "workspaceId">>, seed: string) {
  const ws = [...new Set(list.map((p) => p.workspaceId).filter((w): w is string => !!w))];
  if (!ws.length) return {} as Record<string, { id: string; text: string }>;
  const rows = await getDb()
    .select()
    .from(postDescriptions)
    .where(and(await ownedBy(postDescriptions.ownerId), inArray(postDescriptions.workspaceId, ws), eq(postDescriptions.active, true)))
    .orderBy(asc(postDescriptions.createdAt));
  const out: Record<string, { id: string; text: string }> = {};
  for (const p of list) {
    const opts = rows.filter((r) => r.workspaceId === p.workspaceId && forPage(r, p.id));
    if (opts.length) {
      const d = opts[hash32(`${seed}:${p.id}`) % opts.length];
      out[p.id] = { id: d.id, text: d.text };
    }
  }
  return out;
}

export async function countDescriptionUse(ids: string[]) {
  if (!ids.length) return;
  for (const id of ids) {
    await getDb()
      .update(postDescriptions)
      .set({ uses: sql`${postDescriptions.uses} + 1` })
      .where(eq(postDescriptions.id, id));
  }
}

/* ------------------------------------------------------- media pe workspace */

export async function assignVideosToWorkspace(videoIds: string[], workspaceId: string | null) {
  await checkWorkspace(workspaceId);
  const ids = await ownVideoIds(videoIds);
  if (ids.length) await getDb().update(videos).set({ workspaceId }).where(inArray(videos.id, ids));
  return ids.length;
}

/* ------------------------------------------------------- continut pe Pagina */

export async function pageContentList(pageId: string) {
  return getDb()
    .select({
      id: pageContent.id,
      active: pageContent.active,
      createdAt: pageContent.createdAt,
      video: videos,
      posts: sql<number>`(select count(*)::int from post_targets t join posts p on t.post_id = p.id join edits e on p.edit_id = e.id where e.video_id = "videos"."id" and t.page_id = ${pageId} and t.status = 'published')`,
      views: sql<number>`(select coalesce(sum(t.views),0)::int from post_targets t join posts p on t.post_id = p.id join edits e on p.edit_id = e.id where e.video_id = "videos"."id" and t.page_id = ${pageId})`,
    })
    .from(pageContent)
    .innerJoin(videos, eq(pageContent.videoId, videos.id))
    .where(and(eq(pageContent.pageId, pageId), await ownedBy(pageContent.ownerId)))
    .orderBy(desc(pageContent.createdAt));
}

export async function assignContentToPages(pageIds: string[], videoIds: string[]) {
  const ps = await ownPageIds(pageIds);
  const vs = await ownVideoIds(videoIds);
  const uid = await currentUid();
  let n = 0;
  for (const pageId of ps) {
    for (const videoId of vs) {
      const r = await getDb()
        .insert(pageContent)
        .values({ id: newId("pc"), ownerId: uid, pageId, videoId })
        .onConflictDoNothing()
        .returning({ id: pageContent.id });
      n += r.length;
    }
  }
  return n;
}

export async function setPageContent(id: string, patch: { active?: boolean; remove?: boolean }) {
  const where = and(eq(pageContent.id, id), await ownedBy(pageContent.ownerId));
  if (patch.remove) await getDb().delete(pageContent).where(where);
  else if (patch.active !== undefined) await getDb().update(pageContent).set({ active: patch.active }).where(where);
}

/* ------------------------------------------------------- sumar pe workspace */

export async function contentSummary(workspaceId: string | null) {
  const db = getDb();
  const own = await ownedBy(videos.ownerId);
  const ws = workspaceId ? eq(videos.workspaceId, workspaceId) : isNull(videos.workspaceId);
  const [m] = await db
    .select({
      items: sql<number>`count(*)::int`,
      assigned: sql<number>`count(*) filter (where exists(select 1 from page_content pc where pc.video_id = "videos"."id"))::int`,
      views: sql<number>`coalesce(sum((select coalesce(sum(t.views),0) from post_targets t join posts p on t.post_id = p.id join edits e on p.edit_id = e.id where e.video_id = "videos"."id")),0)::int`,
    })
    .from(videos)
    .where(and(own, ws));
  return { items: m?.items ?? 0, assigned: m?.assigned ?? 0, views: m?.views ?? 0 };
}
