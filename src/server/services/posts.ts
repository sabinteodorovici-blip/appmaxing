/**
 * Composer + programare: o postare = un edit (video) trimis pe mai multe Pagini.
 * Fiecare Pagina primeste un "target" cu randarea ei unica, caption unic si ora proprie.
 * Folosit de interfata (API) si de serverul MCP.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, notLike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { fileUrl } from "../config";
import { newId } from "@/lib/utils";
import { checkSlot, planPost, Occupancy, nextValidTime, type PageRules, type Slot } from "@/lib/schedule";
import { buildCaptions, normalizeTag } from "@/lib/caption-variant";
import { hash32, prng } from "@/lib/variant";
import { AI_REPOST_PREFIX } from "@/lib/ai-influencer";
import { cancelByRef } from "../jobs/queue";
import { createEdit, getEdit, type Edit } from "./edits";
import { getPage, listPages, type Page } from "./pages";
import { enqueueRenders, getRender, retryRender, type Render } from "./renders";
import { getSchedulerRules } from "./settings";
import { ownedBy } from "../scope";
import { hiddenFilter } from "../vault";
import { countDescriptionUse, pickDescriptions } from "./content";
import { listWorkspaces } from "./workspaces";

const { posts, postTargets, pages, renders, edits, videos } = schema;
export type Post = typeof posts.$inferSelect;
export type Target = typeof postTargets.$inferSelect;
export type TargetStatus = "draft" | "scheduled" | "publishing" | "published" | "failed" | "canceled";

/* ------------------------------------------------------------------ input */

export const scheduleInput = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("auto"), startAt: z.number().int().optional() }),
  z.object({ mode: z.literal("manual"), times: z.record(z.string(), z.number().int()) }),
  z.object({ mode: z.literal("draft") }),
]);
export type ScheduleInput = z.infer<typeof scheduleInput>;

export const postInput = z
  .object({
    editId: z.string().optional(),
    videoId: z.string().optional(),
    renderId: z.string().optional(),
    pageIds: z.union([z.array(z.string()).min(1), z.literal("all")]),
    caption: z.string().max(5000).default(""),
    hashtags: z.array(z.string().max(80)).max(60).default([]),
    firstComment: z.string().max(2000).nullish(),
    title: z.string().max(200).optional(),
    schedule: scheduleInput.default({ mode: "auto" }),
    seed: z.string().max(64).optional(), // acelasi seed in preview si la creare = aceleasi ore si caption-uri
  })
  .refine((d) => !!(d.editId || d.videoId || d.renderId), "pick an edit, a video or a render");
export type PostInput = z.input<typeof postInput>;

/* ---------------------------------------------------------------- helpers */

export function pageRules(p: Page): PageRules {
  return {
    id: p.id,
    postsPerDay: p.postsPerDay,
    minGapMinutes: p.minGapMinutes,
    activeFrom: p.activeFrom,
    activeTo: p.activeTo,
    timezone: p.timezone,
    warmupFrom: p.warmupFrom,
  };
}

/** Programarile existente care ocupa locuri (pentru limite si pauze). */
export async function occupiedSlots(excludeTargetIds: string[] = []): Promise<Slot[]> {
  const since = Date.now() - 3 * 86_400_000;
  const rows = await getDb()
    .select({ id: postTargets.id, pageId: postTargets.pageId, scheduledAt: postTargets.scheduledAt, publishedAt: postTargets.publishedAt })
    .from(postTargets)
    .where(
      and(
        inArray(postTargets.status, ["scheduled", "publishing", "published"]),
        isNotNull(postTargets.scheduledAt),
        or(gte(postTargets.scheduledAt, since), gte(postTargets.publishedAt, since)),
        await ownedBy(postTargets.ownerId),
      ),
    );
  const ex = new Set(excludeTargetIds);
  return rows.filter((r) => !ex.has(r.id)).map((r) => ({ pageId: r.pageId, at: r.publishedAt ?? r.scheduledAt! }));
}

async function resolveContent(input: { editId?: string; videoId?: string; renderId?: string }) {
  let fixedRender: Render | null = null;
  let edit: Edit | null = null;
  if (input.renderId) {
    fixedRender = await getRender(input.renderId);
    if (!fixedRender) throw new Error("Render not found");
    edit = await getEdit(fixedRender.editId);
  } else if (input.editId) {
    edit = await getEdit(input.editId);
  } else if (input.videoId) {
    // Un video fara edit: cel mai recent edit al lui sau unul nou cu template-ul implicit.
    const [existing] = await getDb()
      .select()
      .from(edits)
      // Editurile facute pentru o reluare AI Influencer nu se refolosesc la postari obisnuite.
      .where(and(eq(edits.videoId, input.videoId), notLike(edits.name, `${AI_REPOST_PREFIX}%`), await ownedBy(edits.ownerId)))
      .orderBy(desc(edits.updatedAt))
      .limit(1);
    edit = existing ?? (await createEdit(input.videoId));
  }
  if (!edit) throw new Error("Edit not found");
  return { edit, fixedRender };
}

async function resolvePages(pageIds: string[] | "all"): Promise<Page[]> {
  const list =
    pageIds === "all" ? await listPages(true) : (await Promise.all(pageIds.map((id) => getPage(id)))).filter((p): p is Page => !!p);
  if (list.length === 0) throw new Error("No Page selected (or no active Page)");
  return list;
}

/** Randarea folosita pentru fiecare Pagina: una proaspata existenta sau una noua pusa in coada. */
async function renderPlan(edit: Edit, list: Page[], fixedRender: Render | null) {
  const db = getDb();
  const out: Record<string, { renderId: string | null; state: "ready" | "pending" | "new" }> = {};
  const candidates = await db
    .select()
    .from(renders)
    .where(and(eq(renders.editId, edit.id), inArray(renders.status, ["done", "queued", "running"])))
    .orderBy(desc(renders.createdAt));
  const usedRenders = new Set<string>();
  if (list.some((p) => p.repurpose) && candidates.length) {
    const used = await db
      .select({ id: postTargets.renderId })
      .from(postTargets)
      .where(inArray(postTargets.renderId, candidates.map((c) => c.id)));
    used.forEach((u) => u.id && usedRenders.add(u.id));
  }
  for (const p of list) {
    if (fixedRender && (fixedRender.pageId === p.id || (list.length === 1 && !fixedRender.pageId))) {
      out[p.id] = { renderId: fixedRender.id, state: fixedRender.status === "done" ? "ready" : "pending" };
      continue;
    }
    // Doar randari facute dupa ultima modificare a editului. Cu repurposing, doar randari nefolosite inca
    // (fiecare upload trebuie sa fie alt fisier).
    const r = candidates.find((c) => c.pageId === p.id && c.createdAt >= edit.updatedAt && (!p.repurpose || !usedRenders.has(c.id)));
    out[p.id] = r ? { renderId: r.id, state: r.status === "done" ? "ready" : "pending" } : { renderId: null, state: "new" };
  }
  return out;
}

async function planTimes(list: Page[], schedule: ScheduleInput, seed: string, excludeTargetIds: string[] = []) {
  const times: Record<string, number | null> = {};
  if (schedule.mode === "draft") {
    list.forEach((p) => (times[p.id] = null));
    return times;
  }
  const rules = await getSchedulerRules();
  const existing = await occupiedSlots(excludeTargetIds);
  const auto: Page[] = [];
  for (const p of list) {
    const t = schedule.mode === "manual" ? schedule.times[p.id] : undefined;
    if (t != null) {
      times[p.id] = t;
      existing.push({ pageId: p.id, at: t });
    } else auto.push(p);
  }
  if (auto.length) {
    const startAt = Math.max(Date.now(), schedule.mode === "auto" ? (schedule.startAt ?? 0) : 0);
    for (const s of planPost({ pages: auto.map(pageRules), existing, startAt, seed, rules })) times[s.pageId] = s.at;
  }
  return times;
}

async function captionsFor(post: { caption: string; hashtags: string[]; seed: string }, list: Page[]) {
  const wss = new Map((await listWorkspaces()).map((w) => [w.id, w]));
  return buildCaptions({
    template: post.caption,
    hashtags: post.hashtags,
    seed: post.seed,
    pages: list.map((p) => ({ id: p.id, name: p.name, hashtags: p.hashtags, link: p.workspaceId ? wss.get(p.workspaceId)?.productLink : null, keyword: p.workspaceId ? wss.get(p.workspaceId)?.ctaKeyword : null })),
  });
}

/* ---------------------------------------------------------------- preview */

export async function previewPost(raw: PostInput) {
  const input = postInput.parse(raw);
  const { edit, fixedRender } = await resolveContent(input);
  const list = await resolvePages(input.pageIds);
  const seed = input.seed ?? `preview:${edit.id}:${hash32(input.caption)}`;
  const hashtags = input.hashtags.map(normalizeTag).filter(Boolean);
  const times = await planTimes(list, input.schedule, seed);
  const caps = await captionsFor({ caption: input.caption, hashtags, seed }, list);
  if (!input.caption.trim()) {
    const picked = await pickDescriptions(list, seed);
    for (const p of list) if (picked[p.id]) caps[p.id] = (await captionsFor({ caption: picked[p.id].text, hashtags, seed }, [p]))[p.id];
  }
  const plan = await renderPlan(edit, list, fixedRender);
  const rules = await getSchedulerRules();
  const existing = await occupiedSlots();
  const slots = list
    .map((p) => ({
      pageId: p.id,
      pageName: p.name,
      platform: p.platform,
      timezone: p.timezone,
      at: times[p.id],
      caption: caps[p.id],
      render: plan[p.id].state,
      warnings: input.schedule.mode === "manual" && times[p.id] != null ? checkSlot(pageRules(p), times[p.id]!, existing, rules) : [],
    }))
    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  return { editId: edit.id, slots };
}

/** Urmatoarele locuri libere (fara sa programeze nimic). */
export async function suggestSlots(pageIds: string[] | "all", opts: { startAt?: number } = {}) {
  const list = await resolvePages(pageIds);
  return planPost({
    pages: list.map(pageRules),
    existing: await occupiedSlots(),
    startAt: Math.max(Date.now(), opts.startAt ?? 0),
    seed: `suggest:${Date.now()}`,
    rules: await getSchedulerRules(),
  }).map((s) => ({ ...s, pageName: list.find((p) => p.id === s.pageId)!.name }));
}

/* ----------------------------------------------------------------- create */

export async function createPost(raw: PostInput) {
  const input = postInput.parse(raw);
  const { edit, fixedRender } = await resolveContent(input);
  const list = await resolvePages(input.pageIds);
  const db = getDb();
  const postId = newId("post");
  const seed = input.seed ?? postId;
  const hashtags = input.hashtags.map(normalizeTag).filter(Boolean);
  const times = await planTimes(list, input.schedule, seed);
  const caps = await captionsFor({ caption: input.caption, hashtags, seed }, list);
  // Fara text scris: fiecare Pagina primeste o descriere din workspace-ul ei (Content > Post descriptions).
  const usedDescriptions: string[] = [];
  if (!input.caption.trim()) {
    const picked = await pickDescriptions(list, seed);
    const withDesc = list.filter((p) => picked[p.id]);
    for (const p of withDesc) {
      const one = await captionsFor({ caption: picked[p.id].text, hashtags, seed }, [p]);
      caps[p.id] = one[p.id];
      usedDescriptions.push(picked[p.id].id);
    }
  }
  const plan = await renderPlan(edit, list, fixedRender);

  // Randarile lipsa intra in coada inainte de programare.
  const missing = list.filter((p) => plan[p.id].state === "new").map((p) => p.id);
  if (missing.length) {
    const { renderIds } = await enqueueRenders(edit.id, missing);
    missing.forEach((pid, i) => (plan[pid] = { renderId: renderIds[i], state: "pending" }));
  }

  const draft = input.schedule.mode === "draft";
  await db.transaction(async (tx) => {
    await tx
      .insert(posts)
      .values({
        id: postId,
        ownerId: edit.ownerId,
        editId: edit.id,
        title: input.title?.trim() || edit.name,
        caption: input.caption,
        hashtags,
        firstComment: input.firstComment?.trim() || null,
        status: draft ? "draft" : "scheduled",
        seed,
      });
    for (const p of list) {
      await tx
        .insert(postTargets)
        .values({
          id: newId("tgt"),
          ownerId: edit.ownerId,
          postId,
          pageId: p.id,
          renderId: plan[p.id].renderId,
          caption: caps[p.id],
          scheduledAt: times[p.id],
          status: draft ? "draft" : "scheduled",
        });
    }
  });
  await countDescriptionUse(usedDescriptions);
  return (await getPost(postId))!;
}

/* ------------------------------------------------------------------- read */

const targetSelect = {
  target: postTargets,
  pageName: pages.name,
  platform: pages.platform,
  aiInfluencer: pages.aiInfluencer,
  timezone: pages.timezone,
  renderStatus: renders.status,
  renderThumb: renders.thumbPath,
  renderOutput: renders.outputPath,
};

function decorate<T extends { renderThumb: string | null; renderOutput: string | null }>(r: T) {
  return { ...r, renderThumbUrl: fileUrl(r.renderThumb), renderUrl: fileUrl(r.renderOutput) };
}

export async function getPost(id: string) {
  const db = getDb();
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), await ownedBy(posts.ownerId)))
    .limit(1);
  if (!post) return null;
  const edit = post.editId ? await getEdit(post.editId) : null;
  const [video] = edit ? await db.select().from(videos).where(eq(videos.id, edit.videoId)).limit(1) : [];
  const targets = (
    await db
    .select(targetSelect)
    .from(postTargets)
    .innerJoin(pages, eq(postTargets.pageId, pages.id))
    .leftJoin(renders, eq(postTargets.renderId, renders.id))
    .where(eq(postTargets.postId, id))
    .orderBy(asc(postTargets.scheduledAt))
  ).map(decorate);
  return { post, edit, videoThumbUrl: fileUrl(video?.thumbPath), targets };
}
export type PostDetail = NonNullable<Awaited<ReturnType<typeof getPost>>>;

export async function listPosts(filter: { status?: string; pageId?: string; from?: number; to?: number; limit?: number } = {}) {
  const db = getDb();
  const conds = [];
  const own = await ownedBy(posts.ownerId);
  if (own) conds.push(own);
  if (filter.status) conds.push(eq(posts.status, filter.status));
  if (filter.pageId || filter.from != null || filter.to != null) {
    const tconds = [];
    if (filter.pageId) tconds.push(eq(postTargets.pageId, filter.pageId));
    if (filter.from != null) tconds.push(gte(postTargets.scheduledAt, filter.from));
    if (filter.to != null) tconds.push(lt(postTargets.scheduledAt, filter.to));
    const ids = (await db.selectDistinct({ id: postTargets.postId }).from(postTargets).where(and(...tconds))).map((r) => r.id);
    if (!ids.length) return [];
    conds.push(inArray(posts.id, ids));
  }
  const rows = await db
    .select()
    .from(posts)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(posts.createdAt))
    .limit(filter.limit ?? 100);
  return (await Promise.all(rows.map((p) => getPost(p.id)))).filter((p): p is PostDetail => !!p);
}

/** Toate target-urile dintr-un interval, pentru calendar. */
export async function calendar(from: number, to: number, pageId?: string) {
  const db = getDb();
  const rows = await db
    .select({ ...targetSelect, postTitle: posts.title, videoThumb: videos.thumbPath })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .innerJoin(pages, eq(postTargets.pageId, pages.id))
    .leftJoin(renders, eq(postTargets.renderId, renders.id))
    .leftJoin(edits, eq(posts.editId, edits.id))
    .leftJoin(videos, eq(edits.videoId, videos.id))
    .where(
      and(
        sql`coalesce(${postTargets.publishedAt}, ${postTargets.scheduledAt}) >= ${from}`,
        sql`coalesce(${postTargets.publishedAt}, ${postTargets.scheduledAt}) < ${to}`,
        pageId ? eq(postTargets.pageId, pageId) : undefined,
        await ownedBy(postTargets.ownerId),
        await hiddenFilter(pages.hidden),
      ),
    )
    .orderBy(asc(postTargets.scheduledAt));
  return rows.map((r) => ({ ...decorate(r), videoThumbUrl: fileUrl(r.videoThumb) }));
}

export async function queueStats() {
  const rows = await getDb()
    .select({ status: postTargets.status, n: sql<number>`count(*)::int` })
    .from(postTargets)
    .where(await ownedBy(postTargets.ownerId))
    .groupBy(postTargets.status);
  const out: Record<string, number> = {};
  rows.forEach((r) => (out[r.status] = r.n));
  const [next] = await getDb()
    .select({ at: postTargets.scheduledAt })
    .from(postTargets)
    .where(and(eq(postTargets.status, "scheduled"), await ownedBy(postTargets.ownerId)))
    .orderBy(asc(postTargets.scheduledAt))
    .limit(1);
  return { byStatus: out, nextAt: next?.at ?? null };
}

/* ----------------------------------------------------------------- update */

/** Recalculeaza starea postarii din starile target-urilor. */
export async function refreshPostStatus(postId: string) {
  const db = getDb();
  const st = (await db.select({ s: postTargets.status }).from(postTargets).where(eq(postTargets.postId, postId))).map((r) => r.s);
  let status = "scheduled";
  const has = (s: string) => st.includes(s);
  if (st.length === 0 || st.every((s) => s === "canceled")) status = "canceled";
  else if (st.every((s) => s === "draft" || s === "canceled")) status = "draft";
  else if (has("scheduled") || has("publishing") || has("draft")) status = "scheduled";
  else if (st.every((s) => s === "published" || s === "canceled")) status = "done";
  else if (has("published")) status = "partial";
  else status = "failed";
  await db.update(posts).set({ status, updatedAt: Date.now() }).where(eq(posts.id, postId));
  return status;
}

export const postUpdateInput = z.object({
  title: z.string().min(1).max(200).optional(),
  caption: z.string().max(5000).optional(),
  hashtags: z.array(z.string().max(80)).max(60).optional(),
  firstComment: z.string().max(2000).nullish(),
});

const EDITABLE: TargetStatus[] = ["draft", "scheduled", "failed"];

/** Schimba textul; caption-urile Paginilor nepublicate se regenereaza. */
export async function updatePost(id: string, raw: z.input<typeof postUpdateInput>) {
  const data = postUpdateInput.parse(raw);
  const db = getDb();
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), await ownedBy(posts.ownerId)))
    .limit(1);
  if (!post) throw new Error("Post not found");
  const next = {
    ...post,
    ...data,
    hashtags: data.hashtags ? data.hashtags.map(normalizeTag).filter(Boolean) : post.hashtags,
    firstComment: data.firstComment === undefined ? post.firstComment : data.firstComment?.trim() || null,
  };
  await db
    .update(posts)
    .set({ title: next.title, caption: next.caption, hashtags: next.hashtags, firstComment: next.firstComment, updatedAt: Date.now() })
    .where(eq(posts.id, id));
  if (data.caption !== undefined || data.hashtags !== undefined) {
    const targets = await db.select().from(postTargets).where(and(eq(postTargets.postId, id), inArray(postTargets.status, EDITABLE)));
    const list = (await Promise.all(targets.map((t) => getPage(t.pageId)))).filter((p): p is Page => !!p);
    const caps = await captionsFor(next, list);
    for (const t of targets) {
      if (caps[t.pageId] != null) await db.update(postTargets).set({ caption: caps[t.pageId] }).where(eq(postTargets.id, t.id));
    }
  }
  return (await getPost(id))!;
}

/** Reprogrameaza toate Paginile nepublicate ale unei postari (ex. draft -> programat). */
export async function schedulePost(id: string, raw: ScheduleInput) {
  const schedule = scheduleInput.parse(raw);
  const db = getDb();
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), await ownedBy(posts.ownerId)))
    .limit(1);
  if (!post) throw new Error("Post not found");
  const targets = await db.select().from(postTargets).where(and(eq(postTargets.postId, id), inArray(postTargets.status, EDITABLE)));
  const list = (await Promise.all(targets.map((t) => getPage(t.pageId)))).filter((p): p is Page => !!p);
  const times = await planTimes(list, schedule, `${post.seed}:${Date.now()}`, targets.map((t) => t.id));
  const status: TargetStatus = schedule.mode === "draft" ? "draft" : "scheduled";
  for (const t of targets) {
    await db.update(postTargets).set({ scheduledAt: times[t.pageId] ?? null, status, error: null }).where(eq(postTargets.id, t.id));
  }
  await refreshPostStatus(id);
  return (await getPost(id))!;
}

export async function cancelPost(id: string) {
  const db = getDb();
  if (!(await getPost(id))) throw new Error("Post not found");
  const targets = await db
    .select()
    .from(postTargets)
    .where(and(eq(postTargets.postId, id), inArray(postTargets.status, ["draft", "scheduled", "publishing", "failed"])));
  for (const t of targets) await cancelTarget(t.id);
  await refreshPostStatus(id);
  return getPost(id);
}

export async function deletePost(id: string) {
  const db = getDb();
  if (!(await getPost(id))) return;
  const targets = await db.select({ id: postTargets.id }).from(postTargets).where(eq(postTargets.postId, id));
  for (const t of targets) await cancelByRef(t.id);
  await db.delete(posts).where(eq(posts.id, id));
}

/* ----------------------------------------------------------- per Pagina */

async function getTarget(id: string) {
  const [t] = await getDb()
    .select()
    .from(postTargets)
    .where(and(eq(postTargets.id, id), await ownedBy(postTargets.ownerId)))
    .limit(1);
  if (!t) throw new Error("Scheduled post not found");
  return t;
}

/** Muta o programare la o ora aleasa. Intoarce avertismentele anti-spam (nu blocheaza). */
export async function rescheduleTarget(id: string, at: number) {
  const t = await getTarget(id);
  if (t.status === "published" || t.status === "publishing") throw new Error("This post was already published");
  const page = (await getPage(t.pageId))!;
  const warnings = checkSlot(pageRules(page), at, await occupiedSlots([id]), await getSchedulerRules());
  await getDb().update(postTargets).set({ scheduledAt: at, status: "scheduled", error: null }).where(eq(postTargets.id, id));
  await refreshPostStatus(t.postId);
  return { warnings };
}

/** Muta o programare la urmatorul loc liber care respecta regulile. */
export async function autoRescheduleTarget(id: string, from = Date.now()) {
  const t = await getTarget(id);
  const page = (await getPage(t.pageId))!;
  const rules = await getSchedulerRules();
  const rnd = prng(hash32(`${id}:${from}`));
  const at = nextValidTime(pageRules(page), from, new Occupancy(await occupiedSlots([id])), rules, rnd) + Math.floor(rnd() * 59_000);
  await getDb().update(postTargets).set({ scheduledAt: at, status: "scheduled" }).where(eq(postTargets.id, id));
  await refreshPostStatus(t.postId);
  return at;
}

export async function cancelTarget(id: string) {
  const t = await getTarget(id);
  if (t.status === "published") throw new Error("This post was already published");
  await cancelByRef(id);
  await getDb().update(postTargets).set({ status: "canceled" }).where(eq(postTargets.id, id));
  await refreshPostStatus(t.postId);
}

export async function retryTarget(id: string) {
  const t = await getTarget(id);
  if (t.status === "published" || t.status === "publishing") return;
  // Daca randarea a esuat, o refacem.
  if (t.renderId) {
    const r = await getRender(t.renderId);
    if (r && (r.status === "error" || r.status === "canceled") && r.variantParams.ai) {
      await retryRender(r.id); // reteta reluarii e in randare; una noua ar pierde-o
    } else if (r && (r.status === "error" || r.status === "canceled")) {
      const [post] = await getDb().select().from(posts).where(eq(posts.id, t.postId)).limit(1);
      if (post?.editId) {
        const { renderIds } = await enqueueRenders(post.editId, [t.pageId]);
        await getDb().update(postTargets).set({ renderId: renderIds[0] }).where(eq(postTargets.id, id));
      }
    }
  }
  await getDb().update(postTargets).set({ status: "scheduled", error: null, attempts: 0 }).where(eq(postTargets.id, id));
  await autoRescheduleTarget(id);
}

export async function publishTargetNow(id: string) {
  const t = await getTarget(id);
  if (t.status === "published" || t.status === "publishing") return;
  await getDb().update(postTargets).set({ status: "scheduled", scheduledAt: Date.now(), error: null }).where(eq(postTargets.id, id));
  await refreshPostStatus(t.postId);
}

/** Editeaza caption-ul unei singure Pagini. */
export async function setTargetCaption(id: string, caption: string) {
  const t = await getTarget(id);
  if (t.status === "published" || t.status === "publishing") throw new Error("This post was already published");
  await getDb().update(postTargets).set({ caption: z.string().max(5000).parse(caption) }).where(eq(postTargets.id, id));
}
