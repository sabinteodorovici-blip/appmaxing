/**
 * Composer + programare: o postare = un edit (video) trimis pe mai multe Pagini.
 * Fiecare Pagina primeste un "target" cu randarea ei unica, caption unic si ora proprie.
 * Folosit de interfata (API) si de serverul MCP.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { fileUrl } from "../config";
import { newId } from "@/lib/utils";
import { checkSlot, planPost, Occupancy, nextValidTime, type PageRules, type Slot } from "@/lib/schedule";
import { buildCaptions, normalizeTag } from "@/lib/caption-variant";
import { hash32, prng } from "@/lib/variant";
import { cancelByRef } from "../jobs/queue";
import { createEdit, getEdit, type Edit } from "./edits";
import { getPage, listPages, type Page } from "./pages";
import { enqueueRenders, getRender, type Render } from "./renders";
import { getSchedulerRules } from "./settings";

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
  .refine((d) => !!(d.editId || d.videoId || d.renderId), "alege un edit, un video sau o randare");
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
  };
}

/** Programarile existente care ocupa locuri (pentru limite si pauze). */
export function occupiedSlots(excludeTargetIds: string[] = []): Slot[] {
  const since = Date.now() - 3 * 86_400_000;
  const rows = getDb()
    .select({ id: postTargets.id, pageId: postTargets.pageId, scheduledAt: postTargets.scheduledAt, publishedAt: postTargets.publishedAt })
    .from(postTargets)
    .where(
      and(
        inArray(postTargets.status, ["scheduled", "publishing", "published"]),
        isNotNull(postTargets.scheduledAt),
        or(gte(postTargets.scheduledAt, since), gte(postTargets.publishedAt, since)),
      ),
    )
    .all();
  const ex = new Set(excludeTargetIds);
  return rows.filter((r) => !ex.has(r.id)).map((r) => ({ pageId: r.pageId, at: r.publishedAt ?? r.scheduledAt! }));
}

function resolveContent(input: { editId?: string; videoId?: string; renderId?: string }) {
  let fixedRender: Render | null = null;
  let edit: Edit | null = null;
  if (input.renderId) {
    fixedRender = getRender(input.renderId);
    if (!fixedRender) throw new Error("Randare inexistenta");
    edit = getEdit(fixedRender.editId);
  } else if (input.editId) {
    edit = getEdit(input.editId);
  } else if (input.videoId) {
    // Un video fara edit: cel mai recent edit al lui sau unul nou cu template-ul implicit.
    const existing = getDb().select().from(edits).where(eq(edits.videoId, input.videoId)).orderBy(desc(edits.updatedAt)).get();
    edit = existing ?? createEdit(input.videoId);
  }
  if (!edit) throw new Error("Edit inexistent");
  return { edit, fixedRender };
}

function resolvePages(pageIds: string[] | "all"): Page[] {
  const list = pageIds === "all" ? listPages(true) : pageIds.map((id) => getPage(id)).filter((p): p is Page => !!p);
  if (list.length === 0) throw new Error("Nicio Pagina selectata (sau nicio Pagina activa)");
  return list;
}

/** Randarea folosita pentru fiecare Pagina: una proaspata existenta sau una noua pusa in coada. */
function renderPlan(edit: Edit, list: Page[], fixedRender: Render | null) {
  const db = getDb();
  const out: Record<string, { renderId: string | null; state: "ready" | "pending" | "new" }> = {};
  const candidates = db
    .select()
    .from(renders)
    .where(and(eq(renders.editId, edit.id), inArray(renders.status, ["done", "queued", "running"])))
    .orderBy(desc(renders.createdAt))
    .all();
  for (const p of list) {
    if (fixedRender && (fixedRender.pageId === p.id || (list.length === 1 && !fixedRender.pageId))) {
      out[p.id] = { renderId: fixedRender.id, state: fixedRender.status === "done" ? "ready" : "pending" };
      continue;
    }
    // Doar randari facute dupa ultima modificare a editului.
    const r = candidates.find((c) => c.pageId === p.id && c.createdAt >= edit.updatedAt);
    out[p.id] = r ? { renderId: r.id, state: r.status === "done" ? "ready" : "pending" } : { renderId: null, state: "new" };
  }
  return out;
}

function planTimes(list: Page[], schedule: ScheduleInput, seed: string, excludeTargetIds: string[] = []) {
  const times: Record<string, number | null> = {};
  if (schedule.mode === "draft") {
    list.forEach((p) => (times[p.id] = null));
    return times;
  }
  const rules = getSchedulerRules();
  const existing = occupiedSlots(excludeTargetIds);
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

function captionsFor(post: { caption: string; hashtags: string[]; seed: string }, list: Page[]) {
  return buildCaptions({
    template: post.caption,
    hashtags: post.hashtags,
    seed: post.seed,
    pages: list.map((p) => ({ id: p.id, name: p.name, hashtags: p.hashtags })),
  });
}

/* ---------------------------------------------------------------- preview */

export function previewPost(raw: PostInput) {
  const input = postInput.parse(raw);
  const { edit, fixedRender } = resolveContent(input);
  const list = resolvePages(input.pageIds);
  const seed = input.seed ?? `preview:${edit.id}:${hash32(input.caption)}`;
  const hashtags = input.hashtags.map(normalizeTag).filter(Boolean);
  const times = planTimes(list, input.schedule, seed);
  const caps = captionsFor({ caption: input.caption, hashtags, seed }, list);
  const plan = renderPlan(edit, list, fixedRender);
  const rules = getSchedulerRules();
  const existing = occupiedSlots();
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
export function suggestSlots(pageIds: string[] | "all", opts: { startAt?: number } = {}) {
  const list = resolvePages(pageIds);
  return planPost({
    pages: list.map(pageRules),
    existing: occupiedSlots(),
    startAt: Math.max(Date.now(), opts.startAt ?? 0),
    seed: `suggest:${Date.now()}`,
    rules: getSchedulerRules(),
  }).map((s) => ({ ...s, pageName: list.find((p) => p.id === s.pageId)!.name }));
}

/* ----------------------------------------------------------------- create */

export function createPost(raw: PostInput) {
  const input = postInput.parse(raw);
  const { edit, fixedRender } = resolveContent(input);
  const list = resolvePages(input.pageIds);
  const db = getDb();
  const postId = newId("post");
  const seed = input.seed ?? postId;
  const hashtags = input.hashtags.map(normalizeTag).filter(Boolean);
  const times = planTimes(list, input.schedule, seed);
  const caps = captionsFor({ caption: input.caption, hashtags, seed }, list);
  const plan = renderPlan(edit, list, fixedRender);

  // Randarile lipsa intra in coada inainte de programare.
  const missing = list.filter((p) => plan[p.id].state === "new").map((p) => p.id);
  if (missing.length) {
    const { renderIds } = enqueueRenders(edit.id, missing);
    missing.forEach((pid, i) => (plan[pid] = { renderId: renderIds[i], state: "pending" }));
  }

  const draft = input.schedule.mode === "draft";
  db.transaction((tx) => {
    tx.insert(posts)
      .values({
        id: postId,
        editId: edit.id,
        title: input.title?.trim() || edit.name,
        caption: input.caption,
        hashtags,
        firstComment: input.firstComment?.trim() || null,
        status: draft ? "draft" : "scheduled",
        seed,
      })
      .run();
    for (const p of list) {
      tx.insert(postTargets)
        .values({
          id: newId("tgt"),
          postId,
          pageId: p.id,
          renderId: plan[p.id].renderId,
          caption: caps[p.id],
          scheduledAt: times[p.id],
          status: draft ? "draft" : "scheduled",
        })
        .run();
    }
  });
  return getPost(postId)!;
}

/* ------------------------------------------------------------------- read */

const targetSelect = {
  target: postTargets,
  pageName: pages.name,
  platform: pages.platform,
  timezone: pages.timezone,
  renderStatus: renders.status,
  renderThumb: renders.thumbPath,
  renderOutput: renders.outputPath,
};

function decorate<T extends { renderThumb: string | null; renderOutput: string | null }>(r: T) {
  return { ...r, renderThumbUrl: fileUrl(r.renderThumb), renderUrl: fileUrl(r.renderOutput) };
}

export function getPost(id: string) {
  const db = getDb();
  const post = db.select().from(posts).where(eq(posts.id, id)).get();
  if (!post) return null;
  const edit = post.editId ? getEdit(post.editId) : null;
  const video = edit ? db.select().from(videos).where(eq(videos.id, edit.videoId)).get() : null;
  const targets = db
    .select(targetSelect)
    .from(postTargets)
    .innerJoin(pages, eq(postTargets.pageId, pages.id))
    .leftJoin(renders, eq(postTargets.renderId, renders.id))
    .where(eq(postTargets.postId, id))
    .orderBy(asc(postTargets.scheduledAt))
    .all()
    .map(decorate);
  return { post, edit, videoThumbUrl: fileUrl(video?.thumbPath), targets };
}
export type PostDetail = NonNullable<ReturnType<typeof getPost>>;

export function listPosts(filter: { status?: string; pageId?: string; from?: number; to?: number; limit?: number } = {}) {
  const db = getDb();
  const conds = [];
  if (filter.status) conds.push(eq(posts.status, filter.status));
  if (filter.pageId || filter.from != null || filter.to != null) {
    const tconds = [];
    if (filter.pageId) tconds.push(eq(postTargets.pageId, filter.pageId));
    if (filter.from != null) tconds.push(gte(postTargets.scheduledAt, filter.from));
    if (filter.to != null) tconds.push(lt(postTargets.scheduledAt, filter.to));
    const ids = db.selectDistinct({ id: postTargets.postId }).from(postTargets).where(and(...tconds)).all().map((r) => r.id);
    if (!ids.length) return [];
    conds.push(inArray(posts.id, ids));
  }
  const rows = db
    .select()
    .from(posts)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(posts.createdAt))
    .limit(filter.limit ?? 100)
    .all();
  return rows.map((p) => getPost(p.id)!);
}

/** Toate target-urile dintr-un interval, pentru calendar. */
export function calendar(from: number, to: number, pageId?: string) {
  const db = getDb();
  return db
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
      ),
    )
    .orderBy(asc(postTargets.scheduledAt))
    .all()
    .map((r) => ({ ...decorate(r), videoThumbUrl: fileUrl(r.videoThumb) }));
}

export function queueStats() {
  const rows = getDb().select({ status: postTargets.status }).from(postTargets).all();
  const out: Record<string, number> = {};
  rows.forEach((r) => (out[r.status] = (out[r.status] ?? 0) + 1));
  const next = getDb()
    .select({ at: postTargets.scheduledAt })
    .from(postTargets)
    .where(eq(postTargets.status, "scheduled"))
    .orderBy(asc(postTargets.scheduledAt))
    .limit(1)
    .get();
  return { byStatus: out, nextAt: next?.at ?? null };
}

/* ----------------------------------------------------------------- update */

/** Recalculeaza starea postarii din starile target-urilor. */
export function refreshPostStatus(postId: string) {
  const db = getDb();
  const st = db.select({ s: postTargets.status }).from(postTargets).where(eq(postTargets.postId, postId)).all().map((r) => r.s);
  let status = "scheduled";
  const has = (s: string) => st.includes(s);
  if (st.length === 0 || st.every((s) => s === "canceled")) status = "canceled";
  else if (st.every((s) => s === "draft" || s === "canceled")) status = "draft";
  else if (has("scheduled") || has("publishing") || has("draft")) status = "scheduled";
  else if (st.every((s) => s === "published" || s === "canceled")) status = "done";
  else if (has("published")) status = "partial";
  else status = "failed";
  db.update(posts).set({ status, updatedAt: Date.now() }).where(eq(posts.id, postId)).run();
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
export function updatePost(id: string, raw: z.input<typeof postUpdateInput>) {
  const data = postUpdateInput.parse(raw);
  const db = getDb();
  const post = db.select().from(posts).where(eq(posts.id, id)).get();
  if (!post) throw new Error("Postare inexistenta");
  const next = {
    ...post,
    ...data,
    hashtags: data.hashtags ? data.hashtags.map(normalizeTag).filter(Boolean) : post.hashtags,
    firstComment: data.firstComment === undefined ? post.firstComment : data.firstComment?.trim() || null,
  };
  db.update(posts)
    .set({ title: next.title, caption: next.caption, hashtags: next.hashtags, firstComment: next.firstComment, updatedAt: Date.now() })
    .where(eq(posts.id, id))
    .run();
  if (data.caption !== undefined || data.hashtags !== undefined) {
    const targets = db.select().from(postTargets).where(and(eq(postTargets.postId, id), inArray(postTargets.status, EDITABLE))).all();
    const list = targets.map((t) => getPage(t.pageId)).filter((p): p is Page => !!p);
    const caps = captionsFor(next, list);
    for (const t of targets) if (caps[t.pageId] != null) db.update(postTargets).set({ caption: caps[t.pageId] }).where(eq(postTargets.id, t.id)).run();
  }
  return getPost(id)!;
}

/** Reprogrameaza toate Paginile nepublicate ale unei postari (ex. draft -> programat). */
export function schedulePost(id: string, raw: ScheduleInput) {
  const schedule = scheduleInput.parse(raw);
  const db = getDb();
  const post = db.select().from(posts).where(eq(posts.id, id)).get();
  if (!post) throw new Error("Postare inexistenta");
  const targets = db.select().from(postTargets).where(and(eq(postTargets.postId, id), inArray(postTargets.status, EDITABLE))).all();
  const list = targets.map((t) => getPage(t.pageId)).filter((p): p is Page => !!p);
  const times = planTimes(list, schedule, `${post.seed}:${Date.now()}`, targets.map((t) => t.id));
  const status: TargetStatus = schedule.mode === "draft" ? "draft" : "scheduled";
  for (const t of targets) {
    db.update(postTargets).set({ scheduledAt: times[t.pageId] ?? null, status, error: null }).where(eq(postTargets.id, t.id)).run();
  }
  refreshPostStatus(id);
  return getPost(id)!;
}

export function cancelPost(id: string) {
  const db = getDb();
  const targets = db
    .select()
    .from(postTargets)
    .where(and(eq(postTargets.postId, id), inArray(postTargets.status, ["draft", "scheduled", "publishing", "failed"])))
    .all();
  for (const t of targets) cancelTarget(t.id);
  refreshPostStatus(id);
  return getPost(id);
}

export function deletePost(id: string) {
  const db = getDb();
  const targets = db.select({ id: postTargets.id }).from(postTargets).where(eq(postTargets.postId, id)).all();
  targets.forEach((t) => cancelByRef(t.id));
  db.delete(posts).where(eq(posts.id, id)).run();
}

/* ----------------------------------------------------------- per Pagina */

function getTarget(id: string) {
  const t = getDb().select().from(postTargets).where(eq(postTargets.id, id)).get();
  if (!t) throw new Error("Programare inexistenta");
  return t;
}

/** Muta o programare la o ora aleasa. Intoarce avertismentele anti-spam (nu blocheaza). */
export function rescheduleTarget(id: string, at: number) {
  const t = getTarget(id);
  if (t.status === "published" || t.status === "publishing") throw new Error("Postarea a fost deja publicata");
  const page = getPage(t.pageId)!;
  const warnings = checkSlot(pageRules(page), at, occupiedSlots([id]), getSchedulerRules());
  getDb().update(postTargets).set({ scheduledAt: at, status: "scheduled", error: null }).where(eq(postTargets.id, id)).run();
  refreshPostStatus(t.postId);
  return { warnings };
}

/** Muta o programare la urmatorul loc liber care respecta regulile. */
export function autoRescheduleTarget(id: string, from = Date.now()) {
  const t = getTarget(id);
  const page = getPage(t.pageId)!;
  const rules = getSchedulerRules();
  const rnd = prng(hash32(`${id}:${from}`));
  const at = nextValidTime(pageRules(page), from, new Occupancy(occupiedSlots([id])), rules, rnd) + Math.floor(rnd() * 59_000);
  getDb().update(postTargets).set({ scheduledAt: at, status: "scheduled" }).where(eq(postTargets.id, id)).run();
  refreshPostStatus(t.postId);
  return at;
}

export function cancelTarget(id: string) {
  const t = getTarget(id);
  if (t.status === "published") throw new Error("Postarea a fost deja publicata");
  cancelByRef(id);
  getDb().update(postTargets).set({ status: "canceled" }).where(eq(postTargets.id, id)).run();
  refreshPostStatus(t.postId);
}

export function retryTarget(id: string) {
  const t = getTarget(id);
  if (t.status === "published" || t.status === "publishing") return;
  // Daca randarea a esuat, o refacem.
  if (t.renderId) {
    const r = getRender(t.renderId);
    if (r && (r.status === "error" || r.status === "canceled")) {
      const post = getDb().select().from(posts).where(eq(posts.id, t.postId)).get();
      if (post?.editId) {
        const { renderIds } = enqueueRenders(post.editId, [t.pageId]);
        getDb().update(postTargets).set({ renderId: renderIds[0] }).where(eq(postTargets.id, id)).run();
      }
    }
  }
  getDb().update(postTargets).set({ status: "scheduled", error: null, attempts: 0 }).where(eq(postTargets.id, id)).run();
  autoRescheduleTarget(id);
}

export function publishTargetNow(id: string) {
  const t = getTarget(id);
  if (t.status === "published" || t.status === "publishing") return;
  getDb().update(postTargets).set({ status: "scheduled", scheduledAt: Date.now(), error: null }).where(eq(postTargets.id, id)).run();
  refreshPostStatus(t.postId);
}

/** Editeaza caption-ul unei singure Pagini. */
export function setTargetCaption(id: string, caption: string) {
  const t = getTarget(id);
  if (t.status === "published" || t.status === "publishing") throw new Error("Postarea a fost deja publicata");
  getDb().update(postTargets).set({ caption: z.string().max(5000).parse(caption) }).where(eq(postTargets.id, id)).run();
}
