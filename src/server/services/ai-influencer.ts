/**
 * AI Influencer Repurpose & Autopilot (doar admin).
 *
 * Un cont marcat primeste reguli proprii in locul autopilotului de produse: reel-urile originale care prind se
 * reiau o singura data, la 7 zile dupa postare, intr-o varianta noua facuta gratis. Regulile sunt in
 * src/lib/ai-influencer.ts; aici le aplicam pe datele reale si programam.
 *
 * - Marcarea nu porneste nimic: autopilotul e un comutator separat, oprit implicit.
 * - Nicio generare platita nu porneste din cod: ideile care costa credite sunt doar text, cu raspunsul notat.
 * - Inainte de orice programare recitim contul din Meta, ca sa vedem si reluarile postate de mana sau din alta parte.
 */
import { and, desc, eq, gte, inArray, isNotNull, or } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { fileUrl } from "../config";
import { newId } from "@/lib/utils";
import { currentUid, ownedBy, runAs } from "../scope";
import { enqueue } from "../jobs/queue";
import { syncMetaStats } from "../meta/stats";
import { mergeSpec, type HookItem } from "@/lib/template-schema";
import { generateVariant, PLACEHOLDER_HOOK } from "@/lib/variant";
import {
  AI_REPOST_PREFIX, aiSettings, clipKit, creditIdeas, DAY_MS, infoTimes, inWindow, judge, parseSrt, planVariation, REPOST_AFTER_DAYS, sameCaption,
  type AiSettings, type ClipKit, type CreditIdea, type Step, type Verdict,
} from "@/lib/ai-influencer";
import { getEdit, resolveEditSpec, type Edit } from "./edits";
import { getPage, type Page } from "./pages";
import { cancelTarget, createPost, setTargetCaption } from "./posts";
import { deleteAsset, listAssets } from "./assets";
import { cancelRender } from "./renders";

const { pages, pageReels, aiReposts, postTargets, posts, edits, renders, videos, users } = schema;
type Row = typeof aiReposts.$inferSelect;
type VideoRow = typeof videos.$inferSelect;

/** Cat de proaspata trebuie sa fie lista de reel-uri ca sa programam pe baza ei. */
const FRESH_MS = 20 * 60_000;
/** O singura reluare pe zi si pe cont. */
const REPOST_GAP_MS = 20 * 3600_000;

/** Worker-ul (sistem) trece; in site si prin MCP contul trebuie sa fie admin. Verificat aici, nu doar in interfata. */
export async function assertAdmin() {
  const uid = await currentUid();
  if (uid === null) return;
  const [u] = await getDb().select({ role: users.role, status: users.status }).from(users).where(eq(users.id, uid)).limit(1);
  if (u?.role !== "admin" || u.status !== "active") throw Object.assign(new Error("Admins only"), { status: 403 });
}

async function aiPage(id: string) {
  await assertAdmin();
  const p = await getPage(id);
  if (!p) throw Object.assign(new Error("Page not found"), { status: 404 });
  return p;
}

/* ------------------------------------------------------------- marcare */

export const aiPageInput = z.object({
  aiInfluencer: z.boolean().optional(),
  autopilot: z.boolean().optional(),
  minViews: z.number().int().min(1).max(100_000_000).optional(),
  countFrom: z.number().int().min(0).optional(),
  mirror: z.boolean().optional(),
  montage: z.boolean().optional(),
  info: z.boolean().optional(),
  sound: z.boolean().optional(),
});

/** Marcheaza / demarcheaza contul si ii schimba regulile. Oprirea anuleaza reluarile programate si nepostate. */
export async function updateAiPage(pageId: string, raw: z.input<typeof aiPageInput>) {
  const page = await aiPage(pageId);
  const { aiInfluencer, ...rest } = aiPageInput.parse(raw);
  const marked = aiInfluencer ?? page.aiInfluencer;
  if (marked && page.platform !== "facebook" && page.platform !== "instagram") throw new Error("Only Facebook and Instagram accounts can be marked as AI Influencer");
  if (!marked && rest.autopilot) throw new Error("Mark the account as AI Influencer first");
  const before = aiSettings(page.aiSettings);
  const patch = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) as Partial<AiSettings>;
  // Prima marcare: conteaza doar ce se posteaza de acum, ca reel-urile vechi (ex. dinainte de rebranding) sa nu fie reluate.
  const next: AiSettings = { ...before, ...(page.aiSettings ? {} : { countFrom: Date.now() }), ...patch };
  if (!marked) next.autopilot = false;
  // Contul marcat iese din autopilotul de produse; cele doua nu merg niciodata impreuna.
  await getDb().update(pages).set({ aiInfluencer: marked, aiSettings: next, ...(marked ? { autopilot: false } : {}) }).where(eq(pages.id, page.id));
  if (page.aiInfluencer && !next.autopilot) await cancelPending(page.id);
  return { pageId: page.id, name: page.name, aiInfluencer: marked, settings: next };
}

/** Scoate din coada reluarile care nu au plecat inca. Originalele redevin candidate. */
async function cancelPending(pageId: string, externalId?: string) {
  const db = getDb();
  const list = await db
    .select({ externalId: aiReposts.externalId, targetId: postTargets.id, renderId: postTargets.renderId })
    .from(aiReposts)
    .innerJoin(postTargets, eq(postTargets.postId, aiReposts.postId))
    .where(and(eq(aiReposts.pageId, pageId), eq(aiReposts.status, "scheduled"), inArray(postTargets.status, ["scheduled", "draft", "failed"]), externalId ? eq(aiReposts.externalId, externalId) : undefined));
  for (const r of list) {
    await cancelTarget(r.targetId);
    if (r.renderId) await cancelRender(r.renderId);
    await saveRow(pageId, r.externalId, { status: "tracking", postId: null });
  }
  return list.length;
}

async function saveRow(pageId: string, externalId: string, patch: Partial<Row>) {
  const set = { ...patch, updatedAt: Date.now() };
  await getDb()
    .insert(aiReposts)
    .values({ pageId, externalId, ...set })
    .onConflictDoUpdate({ target: [aiReposts.pageId, aiReposts.externalId], set });
}

/* ------------------------------------------------------------- clipuri */

export const clipKitInput = z.object({
  text: z.enum(["unknown", "clean", "burned"]).optional(),
  cleanVideoId: z.string().nullable().optional(),
  /** SRT / VTT; "" = clipul nu are nevoie de subtitrari; null = nu s-a spus. */
  subtitles: z.string().max(50_000).nullable().optional(),
  info: z.array(z.string().trim().min(1).max(200)).max(4).optional(),
  caption: z.string().max(5000).nullable().optional(),
  soundAssetId: z.string().nullable().optional(),
  voiceAssetId: z.string().nullable().optional(),
});

async function ownVideo(id: string) {
  const [v] = await getDb().select().from(videos).where(and(eq(videos.id, id), await ownedBy(videos.ownerId))).limit(1);
  return v ?? null;
}

/** Tot ce trebuie ca un clip sa poata fi reluat: scrisul din imagine, varianta curata, subtitrari, informatii noi, sunet. */
export async function updateClipKit(videoId: string, raw: z.input<typeof clipKitInput>) {
  await assertAdmin();
  const v = await ownVideo(videoId);
  if (!v) throw Object.assign(new Error("Video not found"), { status: 404 });
  const { subtitles, ...d } = clipKitInput.parse(raw);
  if (d.cleanVideoId) {
    if (d.cleanVideoId === videoId) throw new Error("The clean version must be another clip. If this clip has no text in the picture, say so instead.");
    if (!(await ownVideo(d.cleanVideoId))) throw new Error("Clean version not found in Content");
  }
  for (const [id, kind] of [[d.soundAssetId, "sound"], [d.voiceAssetId, "voice"]] as const) {
    if (id && !(await listAssets(kind)).some((a) => a.id === id)) throw new Error(kind === "sound" ? "Background sound not found" : "Voice track not found");
  }
  const kit: ClipKit = {
    ...clipKit(v.aiKit),
    ...(Object.fromEntries(Object.entries(d).filter(([, x]) => x !== undefined)) as Partial<ClipKit>),
    ...(subtitles !== undefined ? { subtitles: subtitles === null ? null : parseSrt(subtitles) } : {}),
  };
  // Cine da o varianta curata spune implicit ca originalul are scris in imagine.
  if (d.cleanVideoId && d.text === undefined && kit.text === "unknown") kit.text = "burned";
  await getDb().update(videos).set({ aiKit: kit }).where(eq(videos.id, videoId));
  return kit;
}

export async function listSounds() {
  await assertAdmin();
  const view = (a: { id: string; name: string }) => ({ id: a.id, name: a.name });
  const [sounds, voices] = await Promise.all([listAssets("sound"), listAssets("voice")]);
  return { sounds: sounds.map(view), voices: voices.map(view) };
}

export async function removeSound(id: string) {
  await assertAdmin();
  const all = await listSounds();
  if (![...all.sounds, ...all.voices].some((a) => a.id === id)) throw Object.assign(new Error("Sound not found"), { status: 404 });
  await deleteAsset(id);
}

/* ---------------------------------------------------------------- plan */

/** Orice aparitie a unui clip pe cont: publicata (din AppMaxing sau de mana) ori in coada. */
type Posting = {
  externalId: string | null;
  targetId: string | null;
  postId: string | null;
  editId: string | null;
  videoId: string | null;
  text: string;
  at: number;
  live: boolean;
};

export type AiState = "waiting" | "missed" | "unverified" | "ready" | "held" | "blocked" | "repeated" | "scheduled" | "posted" | "failed" | "dismissed";

export type AiItem = {
  externalId: string;
  title: string;
  url: string | null;
  thumbUrl: string | null;
  publishedAt: number;
  dueAt: number;
  views: number | null;
  verdict: Verdict;
  approved: boolean;
  state: AiState;
  note: string;
  /** Ce mai trebuie completat inainte de reluare; null = nimic. Apare si inainte de ziua 7. */
  missing: string | null;
  video: { id: string; title: string } | null;
  kit: ClipKit | null;
  steps: Step[];
  credits: CreditIdea[];
  repost: { postId: string; targetId: string; at: number | null; url: string | null; status: string; views: number | null } | null;
};

type Internal = { item: AiItem; row: Row | undefined; source: Posting; video: VideoRow | null; clean: VideoRow | null; /** Acelasi clip, postat ori programat dupa original de altcineva decat noi. */ later: boolean };

async function loadPlan(page: Page, now: number): Promise<Internal[]> {
  const db = getDb();
  const s = aiSettings(page.aiSettings);
  const [reels, targets, rows, sounds, voices] = await Promise.all([
    db.select().from(pageReels).where(and(eq(pageReels.pageId, page.id), isNotNull(pageReels.publishedAt))).orderBy(desc(pageReels.publishedAt)),
    db
      .select({ id: postTargets.id, postId: postTargets.postId, externalId: postTargets.externalId, externalUrl: postTargets.externalUrl, status: postTargets.status, caption: postTargets.caption, views: postTargets.views, scheduledAt: postTargets.scheduledAt, publishedAt: postTargets.publishedAt, editId: posts.editId, videoId: edits.videoId })
      .from(postTargets)
      .innerJoin(posts, eq(postTargets.postId, posts.id))
      .leftJoin(edits, eq(posts.editId, edits.id))
      .where(and(eq(postTargets.pageId, page.id), inArray(postTargets.status, ["draft", "scheduled", "publishing", "published", "failed", "canceled"]))),
    db.select().from(aiReposts).where(eq(aiReposts.pageId, page.id)),
    listAssets("sound"),
    listAssets("voice"),
  ]);
  const rowOf = new Map(rows.map((r) => [r.externalId, r]));
  const ours = new Set(rows.map((r) => r.postId).filter((x): x is string => !!x));
  const targetOf = new Map(targets.filter((t) => t.externalId).map((t) => [t.externalId!, t]));
  const inList = new Set(reels.map((r) => r.externalId));

  const postings: Posting[] = reels.map((r) => {
    const t = targetOf.get(r.externalId);
    return { externalId: r.externalId, targetId: t?.id ?? null, postId: t?.postId ?? null, editId: t?.editId ?? null, videoId: t?.videoId ?? rowOf.get(r.externalId)?.videoId ?? null, text: t?.caption || r.title, at: r.publishedAt!, live: true };
  });
  for (const t of targets) {
    if (ours.has(t.postId) || (t.externalId && inList.has(t.externalId))) continue;
    const queued = t.status === "scheduled" || t.status === "publishing" || t.status === "draft";
    // Publicat de curand, dar inca neaparut in lista Meta. Ce lipseste de mai mult timp a fost sters de pe cont.
    const justOut = t.status === "published" && (t.publishedAt ?? 0) > now - 2 * DAY_MS;
    if (queued || justOut) postings.push({ externalId: t.externalId, targetId: t.id, postId: t.postId, editId: t.editId, videoId: t.videoId, text: t.caption, at: t.publishedAt ?? t.scheduledAt ?? now, live: false });
  }

  // Varianta curata si originalul sunt acelasi clip.
  const own = page.ownerId ? eq(videos.ownerId, page.ownerId) : undefined;
  const ids = [...new Set(postings.map((p) => p.videoId).filter((x): x is string => !!x))];
  const clips = await db.select().from(videos).where(and(own, or(ids.length ? inArray(videos.id, ids) : undefined, isNotNull(videos.aiKit))));
  const clipOf = new Map(clips.map((v) => [v.id, v]));
  const cleanIds = clips.map((v) => v.aiKit?.cleanVideoId).filter((x): x is string => !!x && !clipOf.has(x));
  if (cleanIds.length) for (const v of await db.select().from(videos).where(and(own, inArray(videos.id, cleanIds)))) clipOf.set(v.id, v);
  const rootOf = new Map(clips.filter((v) => v.aiKit?.cleanVideoId).map((v) => [v.aiKit!.cleanVideoId!, v.id]));
  const root = (id: string | null) => (id ? (rootOf.get(id) ?? id) : null);
  const same = (a: Posting, b: Posting) => (!!a.videoId && !!b.videoId && root(a.videoId) === root(b.videoId)) || sameCaption(a.text, b.text);

  const out: Internal[] = [];
  for (const p of postings) {
    if (!p.live || p.at < s.countFrom || (p.postId && ours.has(p.postId))) continue;
    const reel = reels.find((r) => r.externalId === p.externalId)!;
    const row = rowOf.get(reel.externalId);
    const video = p.videoId ? (clipOf.get(p.videoId) ?? null) : null;
    const kit = clipKit(video?.aiKit);
    const clean = kit.cleanVideoId ? (clipOf.get(kit.cleanVideoId) ?? null) : null;
    const fresh = inWindow(p.at, reel.updatedAt) && (reel.views ?? -1) >= (row?.views7 ?? -1) && reel.views != null;
    const verdict = judge({ publishedAt: p.at, views: reel.views, views7: fresh ? reel.views : (row?.views7 ?? null), views7At: fresh ? reel.updatedAt : (row?.views7At ?? null), minViews: s.minViews, now });
    const others = postings.filter((x) => x !== p && !(x.postId && ours.has(x.postId)) && same(p, x));
    const earlier = others.find((x) => x.at < p.at);
    const later = others.find((x) => x.at >= p.at);
    const variation = video ? planVariation({ video, clean, kit, settings: s, sounds: sounds.map((a) => a.id), voices: voices.map((a) => a.id), seed: reel.externalId }) : null;
    const dueAt = p.at + REPOST_AFTER_DAYS * DAY_MS;
    const rt = row?.postId ? targets.find((t) => t.postId === row.postId) : undefined;

    const missing = !video ? "its clip in Content" : variation!.missing;
    let state: AiState;
    let note: string;
    if (row?.status === "dismissed") [state, note] = ["dismissed", "Skipped by you."];
    else if (row?.status === "scheduled") {
      if (!rt || rt.status === "canceled") [state, note] = ["dismissed", "The scheduled repost was removed, so it will not be made again."];
      else if (rt.status === "published") [state, note] = ["posted", "Reposted. Each original is reposted once."];
      else if (rt.status === "failed") [state, note] = ["failed", "The repost failed. Open the queue to retry."];
      else [state, note] = ["scheduled", "The new version is in the queue."];
    } else if (earlier) [state, note] = ["repeated", "This is already a repost of an older reel, so it is not repeated."];
    else if (later && !row?.approved) [state, note] = ["repeated", later.live ? "Already reposted on this account." : "A repost of this clip is already in the queue."];
    else if (verdict === "missed") [state, note] = ["missed", `Under ${s.minViews.toLocaleString("en-US")} views in the first 7 days.`];
    else if (verdict === "unverified" && !row?.approved) [state, note] = ["unverified", "Over the goal now, but its views on day 7 were never read. Approve it if you want the repost."];
    else if (verdict === "waiting" || now < dueAt) [state, note] = ["waiting", verdict === "caught" ? "It caught on. The repost waits for day 7." : reel.views == null ? "Meta has not sent its views yet." : "Counting views until day 7."];
    else if (!video) [state, note] = ["blocked", "Posted outside AppMaxing. Pick its clip from Content so a new version can be made."];
    else if (video.status !== "ready") [state, note] = ["blocked", "The clip is not ready in Content."];
    else if (!variation!.steps.some((x) => x.on)) [state, note] = ["blocked", "No free variation is possible, so it would be the same video again."];
    else if (missing) [state, note] = ["held", `On hold, not posted without the mirror. Missing: ${missing}.`];
    else [state, note] = ["ready", row?.error ? `Last try failed: ${row.error}` : "Ready for its new version."];

    out.push({
      row, source: p, video, clean, later: !!later,
      item: {
        externalId: reel.externalId, title: reel.title || "Untitled reel", url: reel.url, thumbUrl: reel.thumbUrl ?? fileUrl(video?.thumbPath), publishedAt: p.at, dueAt, views: reel.views, verdict, approved: !!row?.approved, state, note, missing: ["waiting", "unverified", "blocked", "held"].includes(state) ? missing : null,
        video: video ? { id: video.id, title: video.title } : null, kit: video ? kit : null, steps: variation?.steps ?? [],
        credits: creditIdeas({ verdict, views: reel.views, minViews: s.minViews, kit, answers: row?.creditAnswers ?? {} }),
        repost: rt ? { postId: rt.postId, targetId: rt.id, at: rt.publishedAt ?? rt.scheduledAt, url: rt.externalUrl, status: rt.status, views: rt.views } : null,
      },
    });
  }
  return out;
}

/** Tot ce arata tab-ul AI Influencer al unui cont. Nu schimba nimic. */
export async function aiPlan(pageId: string, now = Date.now()) {
  const page = await aiPage(pageId);
  const items = page.aiInfluencer ? (await loadPlan(page, now)).map((x) => x.item) : [];
  return { pageId: page.id, name: page.name, aiInfluencer: page.aiInfluencer, settings: aiSettings(page.aiSettings), statsAt: page.statsAt, statsError: page.statsError, items };
}

/** Conturile adminului, cu marcajul si cate reluari au. */
export async function aiOverview() {
  await assertAdmin();
  const list = await getDb().select().from(pages).where(and(await ownedBy(pages.ownerId), inArray(pages.platform, ["facebook", "instagram"]), eq(pages.hidden, false)));
  return Promise.all(
    list.map(async (p) => {
      const items = p.aiInfluencer ? (await aiPlan(p.id)).items : [];
      const n = (...s: AiState[]) => items.filter((i) => s.includes(i.state)).length;
      return {
        id: p.id, name: p.name, platform: p.platform, avatarUrl: p.avatarUrl, aiInfluencer: p.aiInfluencer, settings: aiSettings(p.aiSettings),
        caught: items.filter((i) => i.verdict === "caught").length, queued: n("scheduled"), posted: n("posted"), needsYou: n("held", "blocked", "unverified", "failed"),
        credits: items.flatMap((i) => i.credits.filter((c) => !c.answer).map((c) => ({ ...c, externalId: i.externalId, title: i.title }))),
      };
    }),
  );
}

/** Conturile abia conectate (id-urile din linkul de intoarcere de la Meta), ca adminul sa le poata marca pe loc. Gol pentru ceilalti. */
export async function freshAccounts(ids: string | undefined) {
  const list = (ids ?? "").split(",").filter(Boolean).slice(0, 40);
  if (!list.length) return [];
  try {
    await assertAdmin();
  } catch {
    return [];
  }
  return getDb()
    .select({ id: pages.id, name: pages.name, platform: pages.platform, avatarUrl: pages.avatarUrl, aiInfluencer: pages.aiInfluencer })
    .from(pages)
    .where(and(inArray(pages.id, list), inArray(pages.platform, ["facebook", "instagram"]), await ownedBy(pages.ownerId)));
}

/* ------------------------------------------------------------- actiuni */

export const aiItemInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("dismiss") }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("link"), videoId: z.string().nullable() }),
  z.object({ action: z.literal("credit"), key: z.string().max(60), answer: z.enum(["approved", "declined"]).nullable() }),
]);

export async function updateAiItem(pageId: string, externalId: string, raw: z.input<typeof aiItemInput>) {
  const page = await aiPage(pageId);
  if (!page.aiInfluencer) throw new Error("Mark the account as AI Influencer first");
  const a = aiItemInput.parse(raw);
  const db = getDb();
  const [reel] = await db.select().from(pageReels).where(and(eq(pageReels.pageId, pageId), eq(pageReels.externalId, externalId))).limit(1);
  if (!reel) throw Object.assign(new Error("Reel not found on this account"), { status: 404 });
  const [row] = await db.select().from(aiReposts).where(and(eq(aiReposts.pageId, pageId), eq(aiReposts.externalId, externalId))).limit(1);
  if (a.action === "dismiss") {
    await cancelPending(pageId, externalId);
    await saveRow(pageId, externalId, { status: "dismissed", approved: false });
  } else if (a.action === "restore") {
    const [t] = row?.postId ? await db.select({ status: postTargets.status }).from(postTargets).where(eq(postTargets.postId, row.postId)).limit(1) : [];
    if (t && t.status !== "canceled") throw new Error("The repost is already in the queue or posted");
    await saveRow(pageId, externalId, { status: "tracking", postId: null, error: null });
  } else if (a.action === "approve") await saveRow(pageId, externalId, { approved: true });
  else if (a.action === "link") {
    if (a.videoId && !(await ownVideo(a.videoId))) throw new Error("Video not found");
    await saveRow(pageId, externalId, { videoId: a.videoId });
  } else {
    // Doar notam raspunsul. Generarea o face un om, in alta parte.
    const answers = { ...(row?.creditAnswers ?? {}) };
    if (a.answer) answers[a.key] = a.answer;
    else delete answers[a.key];
    await saveRow(pageId, externalId, { creditAnswers: answers });
  }
  return (await aiPlan(pageId)).items.find((i) => i.externalId === externalId) ?? null;
}

/* ----------------------------------------------------------- autopilot */

/** Hook-urile proprii ale editului original, asa cum au aparut. Cele din pool sau din workspace nu se reiau. */
async function ownHooks(edit: Edit | null, source: Posting): Promise<HookItem[]> {
  if (!edit) return [];
  const [r] = source.targetId
    ? await getDb().select({ v: renders.variantParams }).from(postTargets).innerJoin(renders, eq(postTargets.renderId, renders.id)).where(eq(postTargets.id, source.targetId)).limit(1)
    : [];
  return edit.hooks.flatMap((h) => {
    const shown = r?.v.hookTexts[h.id] ?? h.text;
    if (!shown.trim() || h.text.trim() === PLACEHOLDER_HOOK || ![h.text, ...h.variants].includes(shown)) return [];
    return [{ ...h, text: shown, variants: [], chance: undefined }];
  });
}

/** Face editul si randarea noii variante si o pune in coada contului. */
async function scheduleRepost(page: Page, x: Internal, now: number) {
  const db = getDb();
  const video = x.video!;
  const s = aiSettings(page.aiSettings);
  const [sounds, voices] = await Promise.all([listAssets("sound"), listAssets("voice")]);
  const v = planVariation({ video, clean: x.clean, kit: clipKit(video.aiKit), settings: s, sounds: sounds.map((a) => a.id), voices: voices.map((a) => a.id), seed: x.item.externalId });
  const src = v.useClean ? x.clean! : video;
  const old = x.source.editId ? await getEdit(x.source.editId) : null;
  const hooks = await ownHooks(old, x.source);
  const times = infoTimes(v.info.length, Math.min(old?.trimEndMs ?? Infinity, src.durationMs ?? 0) - (old?.trimStartMs ?? 0));
  const info: HookItem[] = v.info.map((text, i) => ({ id: `info${i + 1}`, text, variants: [], ...times[i], y: hooks.length ? 0.3 : 0.16, align: "center" }));

  const editId = newId("edt");
  await db.insert(edits).values({
    id: editId, ownerId: page.ownerId, videoId: src.id, templateId: old?.templateId ?? page.defaultTemplateId, name: `${AI_REPOST_PREFIX}${video.title}`.slice(0, 200),
    overrides: old?.overrides ?? {}, hooks: [...hooks, ...info], trimStartMs: old?.trimStartMs ?? 0, trimEndMs: old?.trimEndMs ?? null,
  });
  const edit = (await getEdit(editId))!;
  let spec = await resolveEditSpec(edit);
  if (info.length) spec = mergeSpec(spec, { hook: { enabled: true } });
  if (v.recipe.subtitles?.length) spec = mergeSpec(spec, { captions: { enabled: true, uppercase: false, size: 68 } });

  const renderId = newId("rnd");
  // Fara hook pool si fara overlay-urile workspace-ului: pe ecran ajunge doar ce s-a scris pentru clipul asta.
  const params = generateVariant({ videoId: src.id, page: { id: page.id, variantSalt: page.variantSalt, hookPool: [], allowMirror: false, repurpose: true }, spec, hooks: edit.hooks, nonce: renderId });
  // Taierea de la final sta mica, sa nu pice ultimul cuvant.
  const variantParams = { ...params, mirror: v.mirror, trimStartMs: Math.min(params.trimStartMs, 100), trimEndMs: Math.min(params.trimEndMs, 200), ai: v.recipe };
  await db.insert(renders).values({ id: renderId, ownerId: page.ownerId, editId, pageId: page.id, batchId: null, variantParams, specSnapshot: spec, status: "queued" });

  const [orig] = x.source.postId ? await db.select().from(posts).where(eq(posts.id, x.source.postId)).limit(1) : [];
  const caption = clipKit(video.aiKit).caption?.trim() || x.source.text;
  const post = await createPost({ renderId, pageIds: [page.id], caption, firstComment: orig?.firstComment, title: `${AI_REPOST_PREFIX}${orig?.title ?? video.title}`.slice(0, 200), schedule: { mode: "auto", startAt: now } });
  await saveRow(page.id, x.item.externalId, { status: "scheduled", postId: post.post.id, videoId: video.id, error: null });
  // Descrierea originala are deja hashtag-urile ei; nu le mai adaugam pe ale Paginii inca o data.
  await setTargetCaption(post.targets[0].target.id, caption);
  await enqueue("render", renderId, {}, 5);
  return post;
}

export type AiRunResult = { pageId: string; name: string; tracked: number; canceled: number; scheduled: { externalId: string; postId: string } | null; note?: string };

/**
 * Ruleaza in worker, dupa sincronizarea cifrelor. Pe orice cont marcat noteaza views-urile din primele 7 zile;
 * programeaza doar unde autopilotul e pornit, cel mult o reluare pe zi.
 */
export async function runAiInfluencer(opts: { now?: number; pageId?: string; log?: (m: string) => void; refresh?: (pageId: string) => Promise<unknown> } = {}): Promise<AiRunResult[]> {
  const now = opts.now ?? Date.now();
  const log = opts.log ?? (() => {});
  const refresh = opts.refresh ?? ((pageId: string) => syncMetaStats({ pageId, maxAgeMs: FRESH_MS / 2 }));
  const db = getDb();
  const list = await db
    .select({ page: pages, role: users.role })
    .from(pages)
    .leftJoin(users, eq(pages.ownerId, users.id))
    .where(and(eq(pages.aiInfluencer, true), opts.pageId ? eq(pages.id, opts.pageId) : undefined));
  const out: AiRunResult[] = [];
  for (const { page, role } of list) {
    // Proprietarul nu mai e admin: functia nu mai e a lui.
    if (page.ownerId && role !== "admin") continue;
    const res: AiRunResult = { pageId: page.id, name: page.name, tracked: 0, canceled: 0, scheduled: null };
    out.push(res);
    try {
      await runAs(page.ownerId, () => runPage(page, now, res, refresh));
    } catch (e) {
      res.note = (e as Error).message;
    }
    if (res.scheduled || res.canceled || res.note) log(`[ai-influencer] ${page.name}: ${res.scheduled ? "o reluare programata" : (res.note ?? "")}${res.canceled ? ` ${res.canceled} anulate` : ""}`);
  }
  return out;
}

async function trackViews(page: Page, now: number) {
  const db = getDb();
  const s = aiSettings(page.aiSettings);
  const reels = await db.select().from(pageReels).where(and(eq(pageReels.pageId, page.id), gte(pageReels.publishedAt, Math.max(s.countFrom, now - 10 * DAY_MS))));
  const known = new Map((await db.select().from(aiReposts).where(eq(aiReposts.pageId, page.id))).map((r) => [r.externalId, r]));
  let n = 0;
  for (const r of reels) {
    if (r.views == null || !inWindow(r.publishedAt!, r.updatedAt)) continue;
    const row = known.get(r.externalId);
    if (row?.views7At != null && (row.views7At >= r.updatedAt || (row.views7 ?? 0) > r.views)) continue;
    await saveRow(page.id, r.externalId, { views7: r.views, views7At: r.updatedAt });
    n++;
  }
  return n;
}

async function runPage(first: Page, now: number, res: AiRunResult, refresh: (pageId: string) => Promise<unknown>) {
  let page = first;
  res.tracked = await trackViews(page, now);
  if (!aiSettings(page.aiSettings).autopilot || !page.active) return;

  let plan = await loadPlan(page, now);
  if (!plan.some((x) => x.item.state === "ready" || x.item.state === "scheduled")) return;
  // Ceva urmeaza sa iasa: recitim contul acum, ca o reluare postata intre timp din alta parte sa fie vazuta.
  await refresh(page.id);
  page = (await getPage(page.id))!;
  if (!page.aiInfluencer || !aiSettings(page.aiSettings).autopilot || !page.active) return;
  if (page.statsError || !page.statsAt || now - page.statsAt > FRESH_MS) {
    res.note = "Could not read what is on the account now, so nothing was scheduled.";
    return;
  }
  await trackViews(page, now);
  plan = await loadPlan(page, now);

  // Clipul a fost reluat intre timp de altcineva: scoatem reluarea noastra din coada.
  for (const x of plan) if (x.item.state === "scheduled" && x.later && !x.row?.approved) res.canceled += await cancelPending(page.id, x.item.externalId);
  if (res.canceled) plan = await loadPlan(page, now);

  if (plan.some((x) => x.item.state === "scheduled" || x.item.state === "failed")) return;
  if (plan.some((x) => x.item.state === "posted" && (x.item.repost?.at ?? 0) > now - REPOST_GAP_MS)) return;
  const next = plan.filter((x) => x.item.state === "ready").sort((a, b) => a.item.publishedAt - b.item.publishedAt)[0];
  if (!next) return;
  try {
    const post = await scheduleRepost(page, next, now);
    res.scheduled = { externalId: next.item.externalId, postId: post.post.id };
  } catch (e) {
    await saveRow(page.id, next.item.externalId, { error: (e as Error).message.slice(0, 300) });
    throw e;
  }
}
