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
  signal?: AbortSignal;
  log?: Log;
};

/** Verificari locale inainte de upload, ca sa nu pierdem o incercare din cota Meta. */
export function checkReelFile(file: string) {
  if (!fs.existsSync(file)) throw new Error(`Fisierul video lipseste: ${file}`);
  const size = fs.statSync(file).size;
  if (size === 0) throw new Error("Fisierul video e gol");
  if (size > 1024 * 1024 * 1024) throw new Error("Fisierul depaseste 1 GB, limita Reels");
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

// ---------------- Facebook Page Reels ----------------

type FbStatus = {
  status?: {
    video_status?: string;
    uploading_phase?: { status?: string; bytes_transfered?: number; bytes_transferred?: number; error?: { message?: string } };
    processing_phase?: { status?: string; error?: { message?: string } };
    publishing_phase?: { status?: string; error?: { message?: string } };
  };
};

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
    await graphPost(
      `${pageId}/video_reels`,
      {
        upload_phase: "finish",
        video_id: videoId,
        video_state: input.state ?? "PUBLISHED",
        description: input.caption,
        title: input.title || undefined,
      },
      token,
      signal,
    );
  } catch (e) {
    if (signal?.aborted) throw e;
    if (!(e instanceof MetaError)) throw new MetaError(`Conexiune pierduta la publicare: ${(e as Error).message}`, { ambiguous: true });
    if (e.status === 0 || e.status >= 500) e.ambiguous = true;
    throw e;
  }
  log(`[meta] FB reel ${videoId}: trimis, astept procesarea`);

  // Astept procesarea si publicarea. Pentru DRAFT nu exista faza de publicare.
  const deadline = Date.now() + c.processTimeoutMs;
  while (true) {
    const s = (await graphGet<FbStatus>(videoId, { fields: "status" }, token, signal)).status ?? {};
    const failed = [s.uploading_phase, s.processing_phase, s.publishing_phase].find((p) => p?.status === "error");
    if (failed || s.video_status === "error") {
      throw new MetaError(`Meta a respins videoul: ${failed?.error?.message ?? "eroare la procesare"}`);
    }
    const processed = s.processing_phase?.status === "complete" || s.video_status === "ready";
    const published = s.publishing_phase?.status === "complete" || s.video_status === "published";
    if (processed && (input.state === "DRAFT" || published)) break;
    if (Date.now() > deadline) throw new MetaError("Procesarea la Meta dureaza prea mult. Verifica Pagina in Meta Business Suite inainte sa reincerci.", { ambiguous: true });
    await sleep(c.pollMs, signal);
  }

  let url: string | null = null;
  try {
    const p = await graphGet<{ permalink_url?: string }>(videoId, { fields: "permalink_url" }, token, signal);
    url = p.permalink_url ? (p.permalink_url.startsWith("http") ? p.permalink_url : `https://www.facebook.com${p.permalink_url}`) : null;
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

  const container = await graphPost<{ id: string; uri?: string }>(
    `${igUserId}/media`,
    {
      media_type: "REELS",
      upload_type: "resumable",
      caption: input.caption,
      share_to_feed: input.shareToFeed ?? true,
      thumb_offset: input.coverOffsetMs,
    },
    token,
    signal,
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
    if (Date.now() > deadline) throw new MetaError("Procesarea la Instagram dureaza prea mult.", { status: 503 });
    await sleep(c.pollMs, signal);
  }

  let pub: { id: string };
  try {
    pub = await graphPost<{ id: string }>(`${igUserId}/media_publish`, { creation_id: id }, token, signal);
  } catch (e) {
    // Daca raspunsul s-a pierdut pe drum, postarea poate exista deja.
    if (e instanceof MetaError && !e.isRateLimit && !e.isAuth && !e.isPermission) e.ambiguous = e.status === 0 || e.status >= 500;
    else if (!(e instanceof MetaError)) throw new MetaError(`Conexiune pierduta la publicare: ${(e as Error).message}`, { ambiguous: true });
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
