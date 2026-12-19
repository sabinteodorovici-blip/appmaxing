import { ffmpeg } from "./ffmpeg";

export async function makeThumbnail(input: string, out: string, atMs: number) {
  const t = Math.max(0, atMs / 1000);
  await ffmpeg(["-ss", t.toFixed(2), "-i", input, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", out]);
}

/** Proxy mic, rapid de derulat in browser (540px pe latura mica). */
export async function makeProxy(
  input: string,
  out: string,
  opts: { width: number; height: number; durationMs: number; hasAudio: boolean; onProgress?: (p: number) => void; signal?: AbortSignal },
) {
  const portrait = opts.height >= opts.width;
  const scale = portrait ? "scale=540:-2" : "scale=-2:540";
  await ffmpeg(
    [
      "-i", input,
      "-vf", `${scale},format=yuv420p`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
      "-g", "30",
      ...(opts.hasAudio ? ["-c:a", "aac", "-b:a", "96k"] : ["-an"]),
      "-movflags", "+faststart",
      out,
    ],
    { durationMs: opts.durationMs, onProgress: opts.onProgress, signal: opts.signal },
  );
}

/** Audio WAV 16 kHz mono, formatul cerut de whisper.cpp. */
export async function extractAudio(input: string, out: string, signal?: AbortSignal) {
  await ffmpeg(["-i", input, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", out], { signal });
}
