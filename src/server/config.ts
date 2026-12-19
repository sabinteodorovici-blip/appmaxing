import path from "node:path";
import fs from "node:fs";

const root = process.env.APPMAXING_ROOT ?? process.cwd();

function abs(p: string) {
  return path.isAbsolute(p) ? p : path.join(root, p);
}

export const config = {
  root,
  dataDir: abs(process.env.APPMAXING_DATA_DIR ?? "data"),
  dbFile: abs(process.env.APPMAXING_DB ?? "data/appmaxing.db"),
  storageDir: abs(process.env.APPMAXING_STORAGE ?? "storage"),
  fontsDir: abs(process.env.APPMAXING_FONTS ?? "public/fonts"),
  ffmpeg: process.env.FFMPEG_PATH ?? "ffmpeg",
  ffprobe: process.env.FFPROBE_PATH ?? "ffprobe",
  whisperBin: process.env.WHISPER_BIN ?? "whisper-cli",
  whisperModel: abs(process.env.WHISPER_MODEL ?? "models/ggml-large-v3-turbo.bin"),
  whisperLanguage: process.env.WHISPER_LANGUAGE ?? "en",
  whisperThreads: Number(process.env.WHISPER_THREADS ?? 8),
  videoEncoder: process.env.VIDEO_ENCODER ?? "libx264",
  workerConcurrency: Number(process.env.WORKER_CONCURRENCY ?? 2),
  appUrl: (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
};

/** Setari Meta (Facebook + Instagram). Citite la fiecare apel ca sa mearga si in teste. */
export function metaConfig() {
  const version = process.env.META_GRAPH_VERSION ?? "v26.0";
  return {
    appId: process.env.META_APP_ID ?? "",
    appSecret: process.env.META_APP_SECRET ?? "",
    loginConfigId: process.env.META_LOGIN_CONFIG_ID ?? "",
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
  fs.mkdirSync(config.dataDir, { recursive: true });
  for (const d of Object.values(storageDirs)) fs.mkdirSync(d, { recursive: true });
}

/** Cale relativa la storage/, folosita in DB si in URL-uri (/api/files/...). */
export function toStorageRel(p: string) {
  return path.relative(config.storageDir, p).split(path.sep).join("/");
}

export function fromStorageRel(rel: string) {
  const full = path.resolve(config.storageDir, rel);
  if (!full.startsWith(path.resolve(config.storageDir) + path.sep)) {
    throw new Error("Cale invalida");
  }
  return full;
}

export function fileUrl(rel: string | null | undefined) {
  return rel ? `/api/files/${rel}` : null;
}
