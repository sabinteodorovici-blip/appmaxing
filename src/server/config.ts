import path from "node:path";
import fs from "node:fs";
import os from "node:os";

const root = process.env.APPMAXING_ROOT ?? process.cwd();
/** Pe Vercel doar /tmp se poate scrie. */
const onVercel = !!process.env.VERCEL;
const storageDriver = (process.env.STORAGE_DRIVER ?? (process.env.S3_BUCKET ? "s3" : "local")) as "local" | "s3";

function abs(p: string) {
  return path.isAbsolute(p) ? p : path.join(root, p);
}

export const config = {
  root,
  /**
   * Cu STORAGE_DRIVER=local: aici stau fisierele.
   * Cu STORAGE_DRIVER=s3 (Supabase Storage / Cloudflare R2): aici e doar cache-ul local al worker-ului.
   */
  storageDir: abs(process.env.APPMAXING_STORAGE ?? (onVercel ? path.join(os.tmpdir(), "appmaxing") : "storage")),
  storageDriver,
  onVercel,
  s3: {
    bucket: process.env.S3_BUCKET ?? "appmaxing",
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? "auto",
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "true") !== "false",
  },
  /** Cat timp pastram fisierele finale in cloud (0 = pentru totdeauna). Planul gratuit Supabase are 1 GB. */
  renderRetentionDays: Number(process.env.RENDER_RETENTION_DAYS ?? 0),
  /** Fisierele temporare (wav, .ass, upload-uri) se sterg din cache dupa N zile pe worker. */
  cacheRetentionDays: Number(process.env.CACHE_RETENTION_DAYS ?? 7),
  fontsDir: abs(process.env.APPMAXING_FONTS ?? "public/fonts"),
  ffmpeg: process.env.FFMPEG_PATH ?? "ffmpeg",
  ffprobe: process.env.FFPROBE_PATH ?? "ffprobe",
  /** Transcriere automata la import (pentru subtitrari). Oprita implicit: AUTO_TRANSCRIBE=1 o porneste. */
  autoTranscribe: process.env.AUTO_TRANSCRIBE === "1",
  whisperBin: process.env.WHISPER_BIN ?? "whisper-cli",
  whisperModel: abs(process.env.WHISPER_MODEL ?? "models/ggml-large-v3-turbo.bin"),
  whisperLanguage: process.env.WHISPER_LANGUAGE ?? "en",
  whisperThreads: Number(process.env.WHISPER_THREADS ?? 8),
  videoEncoder: process.env.VIDEO_ENCODER ?? "libx264",
  workerConcurrency: Number(process.env.WORKER_CONCURRENCY ?? 2),
  appUrl: (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
};

/** Configuratia "Instagram API (Unified Login)" din aplicatia Meta AppMaxing. ID public, nu e secret. */
const IG_LOGIN_CONFIGS: Record<string, string> = { "40818389034473301": "978237248560837" };

/** Setari Meta (Facebook + Instagram). Citite la fiecare apel ca sa mearga si in teste. */
export function metaConfig() {
  const version = process.env.META_GRAPH_VERSION ?? "v26.0";
  const appId = process.env.META_APP_ID ?? "";
  return {
    appId,
    appSecret: process.env.META_APP_SECRET ?? "",
    loginConfigId: process.env.META_LOGIN_CONFIG_ID ?? "",
    igLoginConfigId: process.env.META_IG_LOGIN_CONFIG_ID || IG_LOGIN_CONFIGS[appId] || "",
    version,
    graphUrl: (process.env.META_GRAPH_URL ?? "https://graph.facebook.com").replace(/\/$/, ""),
    ruploadUrl: (process.env.META_RUPLOAD_URL ?? "https://rupload.facebook.com").replace(/\/$/, ""),
    dialogUrl: (process.env.META_DIALOG_URL ?? "https://www.facebook.com").replace(/\/$/, ""),
    redirectUri: `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/meta/callback`,
    pollMs: Number(process.env.META_POLL_MS ?? 5000),
    processTimeoutMs: Number(process.env.META_PROCESS_TIMEOUT_MS ?? 15 * 60_000),
  };
}

export function metaConfigured() {
  const c = metaConfig();
  return Boolean(c.appId && c.appSecret);
}

/** Butonul "Continue with Instagram" cere si configuratia Unified Login. */
export function instagramLoginConfigured() {
  return metaConfigured() && Boolean(metaConfig().igLoginConfigId);
}

export const storageDirs = {
  originals: path.join(config.storageDir, "originals"),
  proxies: path.join(config.storageDir, "proxies"),
  thumbs: path.join(config.storageDir, "thumbs"),
  audio: path.join(config.storageDir, "audio"),
  transcripts: path.join(config.storageDir, "transcripts"),
  renders: path.join(config.storageDir, "renders"),
  work: path.join(config.storageDir, "work"),
  uploads: path.join(config.storageDir, "uploads"),
  logos: path.join(config.storageDir, "assets", "logos"),
};

export function ensureDirs() {
  for (const d of Object.values(storageDirs)) fs.mkdirSync(d, { recursive: true });
}

/** Cale relativa la storage/, folosita in DB si in URL-uri (/api/files/...). */
export function toStorageRel(p: string) {
  return path.relative(config.storageDir, p).split(path.sep).join("/");
}

export function fromStorageRel(rel: string) {
  const full = path.resolve(config.storageDir, rel);
  if (!full.startsWith(path.resolve(config.storageDir) + path.sep)) {
    throw new Error("Invalid path");
  }
  return full;
}

export function fileUrl(rel: string | null | undefined) {
  return rel ? `/api/files/${rel}` : null;
}
