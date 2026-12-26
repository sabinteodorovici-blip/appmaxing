import { config } from "../config";
import { run } from "./run";

/**
 * Ruleaza ffmpeg si raporteaza progresul (0..1) pe baza duratei asteptate a iesirii.
 */
export async function ffmpeg(
  args: string[],
  opts: { durationMs?: number; signal?: AbortSignal; onProgress?: (p: number) => void } = {},
) {
  const full = ["-hide_banner", "-y", "-nostdin", "-progress", "pipe:1", "-nostats", ...args];
  let last = 0;
  await run(config.ffmpeg, full, {
    signal: opts.signal,
    onStdoutLine: (line) => {
      if (!opts.onProgress || !opts.durationMs) return;
      const m = /^out_time_us=(\d+)/.exec(line) ?? /^out_time_ms=(\d+)/.exec(line);
      if (m) {
        const p = Math.min(0.999, Number(m[1]) / 1000 / opts.durationMs);
        if (p - last >= 0.01) {
          last = p;
          opts.onProgress(p);
        }
      }
    },
  });
  opts.onProgress?.(1);
}

/**
 * Escapare pentru o valoare de optiune intr-un filtergraph (doua niveluri:
 * optiunea filtrului si descrierea grafului).
 */
export function escapeFilterValue(v: string) {
  const lvl1 = v.replace(/[\\':]/g, (c) => `\\${c}`);
  return lvl1.replace(/[\\'\[\],;]/g, (c) => `\\${c}`);
}

/** Pauzele din sunet, in ms de la inceputul bucatii citite. */
export async function detectSilences(file: string, opts: { startMs: number; durationMs: number; minMs?: number; signal?: AbortSignal }) {
  const out: Array<{ startMs: number; endMs: number }> = [];
  let start: number | null = null;
  await run(
    config.ffmpeg,
    ["-hide_banner", "-nostdin", "-nostats", "-ss", String(opts.startMs / 1000), "-t", String(opts.durationMs / 1000), "-i", file, "-vn", "-af", `silencedetect=noise=-38dB:d=${(opts.minMs ?? 900) / 1000}`, "-f", "null", "-"],
    {
      signal: opts.signal,
      onStderrLine: (l) => {
        const s = /silence_start: (-?[\d.]+)/.exec(l);
        const e = /silence_end: ([\d.]+)/.exec(l);
        if (s) start = Math.max(0, Number(s[1]) * 1000);
        if (e && start != null) {
          out.push({ startMs: start, endMs: Number(e[1]) * 1000 });
          start = null;
        }
      },
    },
  );
  return out;
}
