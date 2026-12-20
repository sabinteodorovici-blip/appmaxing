import fs from "node:fs";
import path from "node:path";
import { config, storageDirs } from "../config";
import { run } from "./run";
import { OUT_H, OUT_W } from "@/lib/crop";
import { escapeFilterValue } from "./ffmpeg";

/**
 * Emoji colorate pe video. libass (care deseneaza hook-urile) nu stie fonturi color, asa ca
 * emoji-ul apare ca patratel. Solutia: in ASS punem in locul emoji-ului un patrat invizibil de
 * marimea literelor (tine locul in rand), aflam unde a ajuns patratul cu o randare de proba
 * si suprapunem acolo poza PNG a emoji-ului (Apple, ca pe iPhone; Noto daca lipseste).
 */

const EMOJI_RE =
  /\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*/gu;

export type TextPart = { kind: "text"; text: string } | { kind: "emoji"; text: string };

export function splitEmoji(s: string): TextPart[] {
  const out: TextPart[] = [];
  let last = 0;
  for (const m of s.matchAll(EMOJI_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ kind: "text", text: s.slice(last, i) });
    out.push({ kind: "emoji", text: m[0] });
    last = i + m[0].length;
  }
  if (last < s.length) out.push({ kind: "text", text: s.slice(last) });
  return out;
}

export function hasEmoji(s: string) {
  EMOJI_RE.lastIndex = 0;
  const r = EMOJI_RE.test(s);
  EMOJI_RE.lastIndex = 0;
  return r;
}

/** Numele fisierului din noto-emoji: emoji_u1f4aa_1f3fb.png (fara FE0F). */
export function notoName(emoji: string) {
  const cps = [...emoji].map((c) => c.codePointAt(0)!).filter((c) => c !== 0xfe0f);
  return `emoji_u${cps.map((c) => c.toString(16)).join("_")}.png`;
}

const NOTO_BASE = "https://raw.githubusercontent.com/googlefonts/noto-emoji/v2.047/png/512/";
// Emoji Apple (stil iPhone), 64px, din pachetul emoji-datasource-apple.
const APPLE_BASE = process.env.EMOJI_BASE_URL ?? "https://cdn.jsdelivr.net/npm/emoji-datasource-apple@16.0.0/img/apple/64/";

/** Numele posibile in emoji-datasource: cu FE0F (forma oficiala) sau fara. */
export function appleNames(emoji: string) {
  const cps = [...emoji].map((c) => c.codePointAt(0)!);
  const full = cps.map((c) => c.toString(16)).join("-");
  const bare = cps.filter((c) => c !== 0xfe0f).map((c) => c.toString(16)).join("-");
  const withVs = cps.length === 1 ? `${full}-fe0f` : null;
  return [...new Set([full, bare, withVs].filter((x): x is string => !!x))].map((n) => `${n}.png`);
}

async function download(url: string, file: string) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

/** Calea locala catre PNG-ul emoji-ului: Apple, altfel Noto. Descarcat o data, apoi din cache. */
export async function emojiPng(emoji: string): Promise<string | null> {
  const dir = path.join(storageDirs.work, "emoji");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `apple_${notoName(emoji).replace(/^emoji_u/, "")}`);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return file;
  const missing = `${file}.missing`;
  if (fs.existsSync(missing) && Date.now() - fs.statSync(missing).mtimeMs < 86_400_000) return null;
  for (const n of appleNames(emoji)) if (await download(APPLE_BASE + n, file)) return file;
  if (await download(NOTO_BASE + notoName(emoji), file)) return file;
  fs.writeFileSync(missing, "");
  return null;
}

/** Patratul (desen ASS) care tine locul unui emoji. size = latura in pixeli. */
export function placeholderDrawing(size: number, color: string | null) {
  const s = Math.round(size);
  // color null = invizibil (doar ocupa loc). Altfel culoare plina, fara contur, pentru randarea de proba.
  const look = color ? `\\1c${color}\\1a&H00&\\3a&HFF&\\4a&HFF&\\bord0\\shad0` : `\\1a&HFF&\\3a&HFF&\\4a&HFF&\\bord0\\shad0`;
  return `{${look}\\p1}m 0 0 l ${s} 0 ${s} ${s} 0 ${s}{\\p0}`;
}

export type EmojiBox = { x: number; y: number; w: number; h: number };

/** Culoarea unica (ASS &HBBGGRR&) folosita la proba pentru emoji-ul cu indexul i. */
export function probeColor(i: number) {
  const g = (40 + i * 23) % 256;
  return { ass: `&H00${g.toString(16).padStart(2, "0")}FF&`.toUpperCase(), r: 255, g, b: 0 };
}

/**
 * Randeaza un singur cadru cu fisierul ASS de proba (fond negru, doar patratele colorate)
 * si intoarce pozitia fiecarui patrat, in ordinea emoji-urilor.
 */
export async function probeBoxes(assText: string, count: number, workId: string): Promise<(EmojiBox | null)[]> {
  fs.mkdirSync(storageDirs.work, { recursive: true });
  const assPath = path.join(storageDirs.work, `${workId}.probe.ass`);
  const rawPath = path.join(storageDirs.work, `${workId}.probe.rgb`);
  fs.writeFileSync(assPath, assText);
  try {
    await run(config.ffmpeg, [
      "-hide_banner", "-y", "-nostdin", "-loglevel", "error",
      "-f", "lavfi", "-i", `color=c=black:s=${OUT_W}x${OUT_H}:d=1:r=1`,
      "-vf", `format=rgb24,ass=filename=${escapeFilterValue(assPath)}:fontsdir=${escapeFilterValue(config.fontsDir)}`,
      "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", rawPath,
    ]);
    const buf = fs.readFileSync(rawPath);
    return findBoxes(buf, OUT_W, OUT_H, count);
  } finally {
    fs.rmSync(assPath, { force: true });
    fs.rmSync(rawPath, { force: true });
  }
}

export function findBoxes(buf: Buffer, w: number, h: number, count: number): (EmojiBox | null)[] {
  const want = Array.from({ length: count }, (_, i) => probeColor(i));
  const b = want.map(() => ({ x0: Infinity, y0: Infinity, x1: -1, y1: -1 }));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      if (buf[o] < 200 || buf[o + 2] > 60) continue;
      const gv = buf[o + 1];
      for (let i = 0; i < want.length; i++) {
        if (Math.abs(gv - want[i].g) <= 4) {
          const q = b[i];
          if (x < q.x0) q.x0 = x;
          if (y < q.y0) q.y0 = y;
          if (x > q.x1) q.x1 = x;
          if (y > q.y1) q.y1 = y;
          break;
        }
      }
    }
  }
  return b.map((q) => (q.x1 < 0 ? null : { x: q.x0, y: q.y0, w: q.x1 - q.x0 + 1, h: q.y1 - q.y0 + 1 }));
}

/**
 * Pentru fiecare hook cu emoji: afla pozitiile si intoarce PNG-urile de pus peste video.
 * Daca un PNG lipseste (emoji necunoscut sau fara internet), locul ramane gol, fara patratel.
 */
export async function planEmojiOverlays(args: {
  hooks: { text: string; startMs: number; endMs: number }[];
  probeAss: (text: string) => string;
  emojisOf: (text: string) => string[];
  animDelayMs: number;
  workId: string;
}) {
  const out: { path: string; x: number; y: number; size: number; startMs: number; endMs: number }[] = [];
  let k = 0;
  for (const h of args.hooks) {
    if (!h.text.trim() || !hasEmoji(h.text) || h.endMs <= h.startMs) continue;
    const emojis = args.emojisOf(h.text);
    const boxes = await probeBoxes(args.probeAss(h.text), emojis.length, `${args.workId}-${k++}`);
    for (let i = 0; i < emojis.length; i++) {
      const b = boxes[i];
      if (!b) continue;
      const png = await emojiPng(emojis[i]);
      if (!png) continue;
      const side = Math.max(b.w, b.h);
      const size = side * 1.08;
      out.push({
        path: png,
        x: b.x + b.w / 2 - size / 2,
        y: b.y + b.h / 2 - size / 2,
        size,
        startMs: Math.min(h.endMs, h.startMs + args.animDelayMs),
        endMs: h.endMs,
      });
    }
  }
  return out;
}
