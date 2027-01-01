import type { TemplateSpec } from "@/lib/template-schema";
import type { VariantParams } from "@/lib/variant";
import { cropRect, OUT_H, OUT_W } from "@/lib/crop";
import type { Segment } from "@/lib/ai-influencer";
import { montageDuration } from "@/lib/ai-influencer";
import { escapeFilterValue } from "./ffmpeg";

export type EmojiOverlay = { path: string; x: number; y: number; size: number; startMs: number; endMs: number };

export type RenderPlan = {
  args: string[];
  outDurationMs: number;
  trimStartMs: number;
  trimEndMs: number;
  speed: number;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Pana la cat schimbam viteza prin reesantionare (ca un pickup mai rapid) in loc de atempo. */
const RESAMPLE_MAX_DELTA = 0.1;

/**
 * Viteza sunetului. atempo taie si lipeste bucati, iar pe muzica se aude ca tremurat/glitch chiar si la 1-3%.
 * La diferentele mici ale variantelor reesantionam: sunetul ramane intreg, se schimba doar inaltimea
 * (sub un semiton la 3%), cu aceeasi durata ca la atempo. La schimbari mari ramane atempo.
 */
export function speedAudioFilters(speed: number): string[] {
  if (speed === 1) return [];
  if (Math.abs(speed - 1) > RESAMPLE_MAX_DELTA) return [`atempo=${f(speed)}`];
  return ["aresample=48000", `asetrate=${Math.round(48000 * speed)}`, "aresample=48000"];
}

const f = (n: number, d = 4) => Number(n.toFixed(d)).toString();

export function planTiming(args: {
  durationMs: number;
  editTrimStartMs: number;
  editTrimEndMs: number | null;
  variant: VariantParams;
}) {
  const { durationMs, editTrimStartMs, editTrimEndMs, variant } = args;
  const trimStartMs = clamp(editTrimStartMs + variant.trimStartMs, 0, Math.max(0, durationMs - 500));
  let trimEndMs = clamp((editTrimEndMs ?? durationMs) - variant.trimEndMs, 0, durationMs);
  if (trimEndMs - trimStartMs < 500) trimEndMs = Math.min(durationMs, trimStartMs + 500);
  const speed = clamp(variant.speed, 0.5, 2);
  const outDurationMs = Math.round((trimEndMs - trimStartMs) / speed);
  return { trimStartMs, trimEndMs, speed, outDurationMs };
}

export function buildRenderArgs(args: {
  input: string;
  src: { width: number; height: number; durationMs: number; hasAudio: boolean };
  spec: TemplateSpec;
  variant: VariantParams;
  editTrimStartMs: number;
  editTrimEndMs: number | null;
  logoPath: string | null;
  assPath: string | null;
  fontsDir: string;
  /** Emoji PNG puse peste video (pozitii in cadrul final 1080x1920, timpi in iesire). */
  emojiOverlays?: EmojiOverlay[];
  /** Montaj nou: bucatile pastrate, in timpul de dupa trim si viteza, fiecare cu incadrarea ei. */
  segments?: Segment[] | null;
  /** Vocea vine din alt fisier decat imaginea (aceeasi durata). */
  voicePath?: string | null;
  /** Sunet nou de fundal, repetat pe toata durata, sub voce. */
  soundPath?: string | null;
  output: string;
  encoder?: string;
}): RenderPlan {
  const { src, spec, variant } = args;
  const timing = planTiming({
    durationMs: src.durationMs,
    editTrimStartMs: args.editTrimStartMs,
    editTrimEndMs: args.editTrimEndMs,
    variant,
  });
  const segs = args.segments?.length ? args.segments : null;
  const t = segs ? { ...timing, outDurationMs: montageDuration(segs) } : timing;
  const { speed } = t;
  const zoom = clamp(spec.crop.zoom * variant.zoom, 1, 4);
  const ox = clamp(spec.crop.offsetX + variant.offsetX, -1, 1);
  const oy = clamp(spec.crop.offsetY + variant.offsetY, -1, 1);
  const fps = spec.export.fps;

  const inputs: string[] = [
    "-ss", f(t.trimStartMs / 1000, 3),
    "-t", f((t.trimEndMs - t.trimStartMs) / 1000, 3),
    "-i", args.input,
  ];
  let nextInput = 1;
  let logoIdx = -1;
  if (args.logoPath && spec.logo.enabled) {
    inputs.push("-i", args.logoPath);
    logoIdx = nextInput++;
  }
  const emojiIdx: number[] = [];
  for (const e of args.emojiOverlays ?? []) {
    inputs.push("-i", e.path);
    emojiIdx.push(nextInput++);
  }
  let voiceIdx = 0;
  if (args.voicePath) {
    inputs.push("-ss", f(t.trimStartMs / 1000, 3), "-t", f((t.trimEndMs - t.trimStartMs) / 1000, 3), "-i", args.voicePath);
    voiceIdx = nextInput++;
  }
  let soundIdx = -1;
  if (args.soundPath) {
    inputs.push("-stream_loop", "-1", "-t", f(t.outDurationMs / 1000, 3), "-i", args.soundPath);
    soundIdx = nextInput++;
  }
  const hasVoice = src.hasAudio || !!args.voicePath;
  let silenceIdx = -1;
  if (!hasVoice) {
    inputs.push("-f", "lavfi", "-t", f(t.outDurationMs / 1000, 3), "-i", "anullsrc=r=48000:cl=stereo");
    silenceIdx = nextInput++;
  }

  const chains: string[] = [];
  const pre = `[0:v]setpts=(PTS-STARTPTS)/${f(speed)}`;
  if (spec.crop.mode === "blurpad") {
    const fgW = Math.round((OUT_W * zoom) / 2) * 2;
    const fgH = Math.round((OUT_H * zoom) / 2) * 2;
    chains.push(`${pre},split=2[bgsrc][fgsrc]`);
    chains.push(
      `[bgsrc]scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},gblur=sigma=40,eq=brightness=-0.12[bg]`,
    );
    chains.push(`[fgsrc]scale=${fgW}:${fgH}:force_original_aspect_ratio=decrease:force_divisible_by=2[fg]`);
    chains.push(`[bg][fg]overlay=x='(W-w)/2*(1+${f(ox)})':y='(H-h)/2*(1+${f(oy)})',setsar=1[base]`);
  } else {
    const r = cropRect(src.width, src.height, zoom, ox, oy);
    chains.push(`${pre},crop=${r.w}:${r.h}:${r.x}:${r.y},scale=${OUT_W}:${OUT_H}:flags=lanczos,setsar=1[base]`);
  }

  const look: string[] = [];
  if (variant.brightness !== 0 || variant.contrast !== 1 || variant.saturation !== 1) {
    look.push(`eq=brightness=${f(variant.brightness, 3)}:contrast=${f(variant.contrast, 3)}:saturation=${f(variant.saturation, 3)}`);
  }
  if (variant.mirror) look.push("hflip");
  look.push(`fps=${fps}`);
  let framed = "base";
  if (segs) {
    chains.push(`[base]fps=${fps},split=${segs.length}${segs.map((_, i) => `[sv${i}]`).join("")}`);
    segs.forEach((s, i) => {
      const w = Math.round(OUT_W / s.zoom / 2) * 2;
      const h = Math.round(OUT_H / s.zoom / 2) * 2;
      const x = Math.round(((OUT_W - w) / 2) * (1 + s.ox));
      const y = Math.round(((OUT_H - h) / 2) * (1 + s.oy));
      const punch = s.zoom > 1 ? `,crop=${w}:${h}:${x}:${y},scale=${OUT_W}:${OUT_H}:flags=lanczos` : "";
      chains.push(`[sv${i}]trim=${f(s.startMs / 1000, 5)}:${f(s.endMs / 1000, 5)},setpts=PTS-STARTPTS${punch},setsar=1[cv${i}]`);
    });
    chains.push(`${segs.map((_, i) => `[cv${i}]`).join("")}concat=n=${segs.length}:v=1:a=0[cut]`);
    framed = "cut";
  }
  chains.push(`[${framed}]${look.join(",")}[looked]`);

  let cur = "looked";
  if (logoIdx >= 0) {
    const lw = Math.round((OUT_W * spec.logo.sizePct) / 100 / 2) * 2;
    const m = spec.logo.margin;
    const x = spec.logo.corner.endsWith("l") ? `${m}` : `W-w-${m}`;
    const y = spec.logo.corner.startsWith("t") ? `${m}` : `H-h-${m}`;
    chains.push(`[${logoIdx}:v]scale=${lw}:-1,format=rgba,colorchannelmixer=aa=${f(spec.logo.opacity, 3)}[logo]`);
    chains.push(`[${cur}][logo]overlay=x=${x}:y=${y}:format=auto[withlogo]`);
    cur = "withlogo";
  }
  if (args.assPath) {
    chains.push(`[${cur}]ass=filename=${escapeFilterValue(args.assPath)}:fontsdir=${escapeFilterValue(args.fontsDir)}[subbed]`);
    cur = "subbed";
  }
  (args.emojiOverlays ?? []).forEach((e, i) => {
    const s = Math.max(2, Math.round(e.size / 2) * 2);
    const t0 = f(e.startMs / 1000, 3);
    const t1 = f(e.endMs / 1000, 3);
    // O singura imagine: overlay o repeta (repeatlast), enable o arata doar cat sta hook-ul.
    chains.push(`[${emojiIdx[i]}:v]scale=${s}:${s}:flags=lanczos,format=rgba[emo${i}]`);
    chains.push(`[${cur}][emo${i}]overlay=x=${Math.round(e.x)}:y=${Math.round(e.y)}:enable='between(t,${t0},${t1})'[emoout${i}]`);
    cur = `emoout${i}`;
  });
  chains.push(`[${cur}]format=yuv420p[vout]`);

  let audioMap: string;
  if (hasVoice) {
    const a: string[] = ["asetpts=PTS-STARTPTS"];
    a.push(...speedAudioFilters(speed));
    let voice = `${voiceIdx}:a`;
    if (segs) {
      // Aceleasi taieturi ca la imagine, ca vocea sa ramana pe buze.
      chains.push(`[${voice}]${a.splice(0).join(",")},asplit=${segs.length}${segs.map((_, i) => `[sa${i}]`).join("")}`);
      segs.forEach((s, i) => chains.push(`[sa${i}]atrim=${f(s.startMs / 1000, 5)}:${f(s.endMs / 1000, 5)},asetpts=PTS-STARTPTS[ca${i}]`));
      chains.push(`${segs.map((_, i) => `[ca${i}]`).join("")}concat=n=${segs.length}:v=0:a=1[acut]`);
      voice = "acut";
    }
    if (spec.export.loudnorm || soundIdx >= 0) a.push("loudnorm=I=-14:TP=-1.5:LRA=11");
    a.push("aresample=48000");
    // loudnorm poate lasa timpi inghesuiti dupa montaj sau mixaj, iar playerele ar pierde sunetul la derulare.
    if (segs || soundIdx >= 0) a.push("asetpts=N/SR/TB");
    chains.push(`[${voice}]${a.join(",")}[${soundIdx >= 0 ? "voice" : "aout"}]`);
    if (soundIdx >= 0) {
      // Fundalul sta mult sub voce si coboara si mai mult cat timp personajul vorbeste.
      chains.push(`[voice]aformat=channel_layouts=stereo,asplit=2[v1][v2]`);
      chains.push(`[${soundIdx}:a]loudnorm=I=-28:TP=-6:LRA=11,aresample=48000,asetpts=N/SR/TB,aformat=channel_layouts=stereo[bg]`);
      chains.push(`[bg][v2]sidechaincompress=threshold=0.05:ratio=4:attack=30:release=500[duck]`);
      chains.push(`[v1][duck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89:level=false,asetpts=N/SR/TB[aout]`);
    }
    audioMap = "[aout]";
  } else if (soundIdx >= 0) {
    chains.push(`[${soundIdx}:a]loudnorm=I=-20:TP=-3:LRA=11,aresample=48000,asetpts=N/SR/TB[aout]`);
    audioMap = "[aout]";
  } else {
    audioMap = `${silenceIdx}:a`;
  }

  const enc = args.encoder ?? "libx264";
  const videoCodec =
    enc === "h264_videotoolbox"
      ? ["-c:v", "h264_videotoolbox", "-b:v", "12M", "-maxrate", "16M", "-profile:v", "high"]
      : ["-c:v", "libx264", "-preset", "medium", "-crf", String(spec.export.crf), "-profile:v", "high"];

  const out = [
    ...inputs,
    "-filter_complex", chains.join(";"),
    "-map", "[vout]",
    "-map", audioMap,
    ...videoCodec,
    "-pix_fmt", "yuv420p",
    "-r", String(fps),
    "-c:a", "aac", "-b:a", `${spec.export.audioBitrateK}k`, "-ar", "48000", "-ac", "2",
    "-t", f(t.outDurationMs / 1000, 3),
    // Fisierul final nu trebuie sa spuna cine l-a facut: generatoarele AI (ex. Higgsfield)
    // pun C2PA / "made with AI" in fisier, iar Instagram il citeste si limiteaza reach-ul.
    // Re-encodarea + optiunile de mai jos scot metadatele globale si pe stream, tag-ul de
    // encoder si SEI-ul x264 (unitatile NAL de tip 6).
    "-map_metadata", "-1",
    "-map_metadata:s", "-1",
    "-map_chapters", "-1",
    "-fflags", "+bitexact",
    "-flags:v", "+bitexact",
    "-flags:a", "+bitexact",
    "-bsf:v", "filter_units=remove_types=6",
    "-movflags", "+faststart",
    args.output,
  ];
  return { args: out, ...t };
}
