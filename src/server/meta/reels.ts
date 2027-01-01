import fs from "node:fs";
import { metaConfig } from "../config";
import { graphGet, graphPost, MetaError, ruploadBinary, sleep } from "./graph";

type Log = (m: string) => void;

export type ReelInput = {
  token: string;
  videoFile: string;
  caption: string;
  title?: string | null;
  firstComment?: string | null;
  /** Eticheta "AI info" pusa de noi la publicare (is_ai_generated). Implicit true: tot continutul nostru e facut cu AI. */
  aiGenerated?: boolean;
  signal?: AbortSignal;
  log?: Log;
};

/** Verificari locale inainte de upload, ca sa nu pierdem o incercare din cota Meta. */
export function checkReelFile(file: string) {
  if (!fs.existsSync(file)) throw new Error(`Video file not found: ${file}`);
  const size = fs.statSync(file).size;
  if (size === 0) throw new Error("The video file is empty");
  if (size > 1024 * 1024 * 1024) throw new Error("The file is over 1 GB, the Reels limit");
  return size;
}

/** Urca bytes cu reluare: daca transferul se rupe, intreaba cati bytes au ajuns si continua de acolo. */
async function uploadWithResume(
  kind: "video-upload" | "ig-api-upload",
  id: string,
  token: string,
  data: Buffer,
  bytesDone: () => Promise<number>,
  signal?: AbortSignal,
) {
  let offset = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await ruploadBinary(kind, id, token, data, offset, signal);
      return;
    } catch (e) {
      if (signal?.aborted || (e instanceof MetaError && (e.isAuth || e.isPermission))) throw e;
      if (attempt === 3) throw e;
      await sleep(1000 * (attempt + 1), signal);
      offset = await bytesDone().catch(() => 0);
      if (offset >= data.length) return;
    }
  }
}

/**
 * Meta (dec 2026): continutul AI realist neetichetat nu mai e recomandat la oameni noi, iar
 * Paginile noi (0 urmaritori) traiesc doar din recomandari => 0 views. Eticheta pusa de noi e
 * neutra pentru reach. Regula: nimic nu iese fara eticheta. Daca Meta refuza campul, postarea esueaza
 * cu motivul clar (alerta pe Telegram vine din alerts.ts), inainte sa apara ceva pe Pagina.
 */
function isUnknownAiParam(e: unknown) {
  return e instanceof MetaError && /is_ai_generated/i.test(e.message);
}

type Form = Record<string, string | number | boolean | null | undefined>;

async function withAiLabel<T>(params: Form, ai: boolean, call: (p: Form) => Promise<T>) {
  if (!ai) return call(params);
  try {
    return await call({ ...params, is_ai_generated: true });
  } catch (e) {
    if (!isUnknownAiParam(e)) throw e;
    throw new MetaError(`Meta refused the AI label, so nothing was published (we never post without it). ${(e as Error).message}`, { status: 400 });
  }
}

/** Pune eticheta AI pe un Reel/postare deja publicata (Graph v27+: is_ai_generated pe obiect). */
export async function labelAiGenerated(objectId: string, token: string, signal?: AbortSignal) {
  return graphPost<{ success?: boolean }>(objectId, { is_ai_generated: true }, token, signal);
}

// ---------------- Facebook Page Reels ----------------

type FbStatus = {
  status?: {
    video_status?: string;
    uploading_phase?: { status?: string; bytes_transfered?: number; bytes_transferred?: number; error?: { message?: string } };
    processing_phase?: { status?: string; error?: { message?: string } };
    publishing_phase?: { status?: string; error?: { message?: string } };
  };
};

/** Reel-ul apare deja in lista publica a Paginii? */
async function isOnPage(pageId: string, videoId: string, token: string, signal?: AbortSignal) {
  try {
    const r = await graphGet<{ data?: Array<{ id: string }> }>(`${pageId}/video_reels`, { fields: "id", limit: 10 }, token, signal);
    return !!r.data?.some((x) => x.id === videoId);
  } catch {
    return false;
  }
}

/**
 * Publica un Reel pe o Pagina Facebook (Reels Publishing API):
 * start -> upload binar la rupload -> finish (PUBLISHED sau DRAFT) -> asteapta procesarea.
 */
export async function publishFacebookReel(pageId: string, input: ReelInput & { state?: "PUBLISHED" | "DRAFT" }) {
  const { token, signal } = input;
  const log = input.log ?? (() => {});
  const c = metaConfig();
  const size = checkReelFile(input.videoFile);
  const data = fs.readFileSync(input.videoFile);

  const start = await graphPost<{ video_id: string; upload_url?: string }>(`${pageId}/video_reels`, { upload_phase: "start" }, token, signal);
  const videoId = start.video_id;
  log(`[meta] FB reel ${videoId}: upload ${(size / 1e6).toFixed(1)} MB`);

  await uploadWithResume(
    "video-upload",
    videoId,
    token,
    data,
    async () => {
      const s = await graphGet<FbStatus>(videoId, { fields: "status" }, token, signal);
      const up = s.status?.uploading_phase;
      return up?.bytes_transfered ?? up?.bytes_transferred ?? 0;
    },
    signal,
  );

  try {
    await withAiLabel(
      {
        upload_phase: "finish",
        video_id: videoId,
        video_state: input.state ?? "PUBLISHED",
        description: input.caption,
        title: input.title || undefined,
      },
      input.aiGenerated ?? true,
      (p) => graphPost(`${pageId}/video_reels`, p, token, signal),
    );
  } catch (e) {
    if (signal?.aborted) throw e;
    if (!(e instanceof MetaError)) throw new MetaError(`Connection lost while publishing: ${(e as Error).message}`, { ambiguous: true });
    if (e.status === 0 || e.status >= 500) e.ambiguous = true;
    throw e;
  }
  log(`[meta] FB reel ${videoId}: trimis, astept procesarea`);

  // Astept procesarea si publicarea. Pentru DRAFT nu exista faza de publicare.
  const deadline = Date.now() + c.processTimeoutMs;
  while (true) {
    let s: NonNullable<FbStatus["status"]>;
    try {
      s = (await graphGet<FbStatus>(videoId, { fields: "status" }, token, signal)).status ?? {};
    } catch (e) {
      // Dupa "finish" reel-ul poate fi deja public, chiar daca Meta nu ne lasa sa-i citim starea (ex. code 100
      // "does not exist" pe 1 ian 2027). Nu e un esec: il cautam pe Pagina si mai intrebam pana la termen.
      if (signal?.aborted || (e instanceof MetaError && e.isAuth)) throw e;
      log(`[meta] FB reel ${videoId}: starea nu se poate citi: ${(e as Error).message}`);
      if (input.state !== "DRAFT" && (await isOnPage(pageId, videoId, token, signal))) break;
      if (Date.now() > deadline) throw new MetaError(`Sent to Meta, but its status can't be read: ${(e as Error).message}.`, { ambiguous: true });
      await sleep(c.pollMs, signal);
      continue;
    }
    const failed = [s.uploading_phase, s.processing_phase, s.publishing_phase].find((p) => p?.status === "error");
    if (failed || s.video_status === "error") {
      throw new MetaError(`Meta a respins videoul: ${failed?.error?.message ?? "eroare la procesare"}`);
    }
    const processed = s.processing_phase?.status === "complete" || s.video_status === "ready";
    const published = s.publishing_phase?.status === "complete" || s.video_status === "published";
    if (processed && (input.state === "DRAFT" || published)) break;
    if (Date.now() > deadline) throw new MetaError("Meta is taking too long to process. Check the Page in Meta Business Suite before retrying.", { ambiguous: true });
    await sleep(c.pollMs, signal);
  }

  let url: string | null = input.state === "DRAFT" ? null : `https://www.facebook.com/reel/${videoId}/`;
  try {
    const p = await graphGet<{ permalink_url?: string }>(videoId, { fields: "permalink_url" }, token, signal);
    if (p.permalink_url) url = p.permalink_url.startsWith("http") ? p.permalink_url : `https://www.facebook.com${p.permalink_url}`;
  } catch {}

  if (input.firstComment && input.state !== "DRAFT") {
    try {
      await graphPost(`${videoId}/comments`, { message: input.firstComment }, token, signal);
    } catch (e) {
      log(`[meta] FB reel ${videoId}: comentariul nu a putut fi pus: ${(e as Error).message}`);
    }
  }
  return { externalId: videoId, url };
}

// ---------------- Instagram Reels ----------------

type IgContainer = {
  id: string;
  status_code?: "EXPIRED" | "ERROR" | "FINISHED" | "IN_PROGRESS" | "PUBLISHED";
  status?: string;
  video_status?: { uploading_phase?: { status?: string; bytes_transferred?: number }; processing_phase?: { status?: string } };
};

/** Cate postari prin API mai poate face contul IG azi (limita Meta pe 24h). */
export async function instagramQuota(igUserId: string, token: string, signal?: AbortSignal) {
  try {
    const r = await graphGet<{ data: Array<{ quota_usage?: number; config?: { quota_total?: number; quota_duration?: number } }> }>(
      `${igUserId}/content_publishing_limit`,
      { fields: "quota_usage,config" },
      token,
      signal,
    );
    const d = r.data?.[0];
    if (!d) return null;
    return { used: d.quota_usage ?? 0, total: d.config?.quota_total ?? 100 };
  } catch {
    return null;
  }
}

/**
 * Publica un Reel pe Instagram (cont Business/Creator legat de o Pagina), din fisier local:
 * container resumable -> upload binar la rupload -> asteapta FINISHED -> media_publish.
 */
export async function publishInstagramReel(igUserId: string, input: ReelInput & { shareToFeed?: boolean; coverOffsetMs?: number }) {
  const { token, signal } = input;
  const log = input.log ?? (() => {});
  const c = metaConfig();
  const size = checkReelFile(input.videoFile);
  const data = fs.readFileSync(input.videoFile);

  const container = await withAiLabel(
    {
      media_type: "REELS",
      upload_type: "resumable",
      caption: input.caption,
      share_to_feed: input.shareToFeed ?? true,
      thumb_offset: input.coverOffsetMs,
    },
    input.aiGenerated ?? true,
    (p) => graphPost<{ id: string; uri?: string }>(`${igUserId}/media`, p, token, signal),
  );
  const id = container.id;
  log(`[meta] IG container ${id}: upload ${(size / 1e6).toFixed(1)} MB`);

  await uploadWithResume(
    "ig-api-upload",
    id,
    token,
    data,
    async () => {
      const s = await graphGet<IgContainer>(id, { fields: "video_status" }, token, signal);
      return s.video_status?.uploading_phase?.bytes_transferred ?? 0;
    },
    signal,
  );

  const deadline = Date.now() + c.processTimeoutMs;
  while (true) {
    const s = await graphGet<IgContainer>(id, { fields: "status_code,status" }, token, signal);
    if (s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") {
      throw new MetaError(`Instagram a respins videoul: ${s.status ?? s.status_code}. Verifica formatul (9:16, 3-90s, H.264, AAC).`);
    }
    if (Date.now() > deadline) throw new MetaError("Instagram is taking too long to process.", { status: 503 });
    await sleep(c.pollMs, signal);
  }

  let pub: { id: string };
  try {
    pub = await graphPost<{ id: string }>(`${igUserId}/media_publish`, { creation_id: id }, token, signal);
  } catch (e) {
    // Daca raspunsul s-a pierdut pe drum, postarea poate exista deja.
    if (e instanceof MetaError && !e.isRateLimit && !e.isAuth && !e.isPermission) e.ambiguous = e.status === 0 || e.status >= 500;
    else if (!(e instanceof MetaError)) throw new MetaError(`Connection lost while publishing: ${(e as Error).message}`, { ambiguous: true });
    throw e;
  }
  log(`[meta] IG media ${pub.id} publicat`);

  let url: string | null = null;
  try {
    url = (await graphGet<{ permalink?: string }>(pub.id, { fields: "permalink" }, token, signal)).permalink ?? null;
  } catch {}

  if (input.firstComment) {
    try {
      await graphPost(`${pub.id}/comments`, { message: input.firstComment }, token, signal);
    } catch (e) {
      log(`[meta] IG ${pub.id}: comentariul nu a putut fi pus: ${(e as Error).message}`);
    }
  }
  return { externalId: pub.id, url };
}
