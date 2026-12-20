import type { TemplateSpec, HookItem } from "@/lib/template-schema";
import type { CaptionLine } from "@/lib/captions";
import { OUT_H, OUT_W } from "@/lib/crop";
import { assColor, assInlineColor, assText, assTime } from "./format";
import { placeholderDrawing, splitEmoji } from "../emoji";
import { CAP_RATIO, type FontName } from "@/lib/fonts";

export type HookEvent = { text: string; startMs: number; endMs: number };

/**
 * Latura emoji-ului relativ la inaltimea majusculelor (ca pe iPhone: putin mai mare decat literele,
 * centrat pe rand).
 */
export const EMOJI_SCALE = 1.25;

export function emojiSide(spec: TemplateSpec) {
  return spec.hook.size * (CAP_RATIO[spec.hook.font as FontName] ?? 0.45) * EMOJI_SCALE;
}

/**
 * Textul unui hook in ASS. Emoji-urile devin patrate: invizibile in randarea finala (peste ele
 * punem PNG-ul) sau colorate, cate o culoare per emoji, in randarea de proba.
 */
export function hookBody(spec: TemplateSpec, raw: string, mode: "final" | "probe", only = -1) {
  const hs = spec.hook;
  const text = (hs.uppercase ? raw.toUpperCase() : raw).trim();
  const parts = splitEmoji(text);
  const alpha = (c: string) => c.slice(2, 4);
  const primary = assColor(hs.color);
  const outline = hs.box ? assColor(hs.boxColor, hs.boxOpacity) : assColor(hs.outlineColor);
  const back = hs.box ? assColor("#000000", 0) : assColor("#000000", 0.6);
  const bord = hs.box ? hs.boxPadding : hs.outlineWidth;
  const shad = hs.box ? 0 : hs.shadow;
  const restore =
    mode === "probe"
      ? `{\\alpha&HFF&\\bord${bord}\\shad${shad}}`
      : `{\\1c${"&H" + primary.slice(4) + "&"}\\1a&H${alpha(primary)}&\\3a&H${alpha(outline)}&\\4a&H${alpha(back)}&\\bord${bord}\\shad${shad}}`;
  let n = 0;
  let out = mode === "probe" ? "{\\alpha&HFF&}" : "";
  for (const p of parts) {
    if (p.kind === "text") out += assText(p.text);
    else {
      const color = mode === "probe" && n === only ? "&HFFFFFF&" : null;
      out += placeholderDrawing(emojiSide(spec), color) + restore;
      n++;
    }
  }
  return { body: out, emojis: parts.filter((p) => p.kind === "emoji").map((p) => p.text) };
}

/** Fisier ASS cu un singur hook, nemiscat, pentru a afla unde ajung emoji-urile. */
export function buildHookProbeAss(spec: TemplateSpec, text: string, only: number) {
  const hs = spec.hook;
  const x = OUT_W / 2;
  const y = Math.round(hs.y * OUT_H);
  const { body } = hookBody(spec, text, "probe", only);
  return header(spec, [`Dialogue: 1,${assTime(0)},${assTime(1000)},Hook,,0,0,0,,{\\pos(${x},${y})}${body}`]);
}

function styleLine(name: string, o: {
  font: string; size: number; primary: string; outline: string; back: string;
  borderStyle: 1 | 3; outlineW: number; shadow: number; marginLR: number;
}) {
  // Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour,
  // Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow,
  // Alignment, MarginL, MarginR, MarginV, Encoding
  return `Style: ${name},${o.font},${o.size},${o.primary},${o.primary},${o.outline},${o.back},0,0,0,0,100,100,0,0,${o.borderStyle},${o.outlineW},${o.shadow},5,${o.marginLR},${o.marginLR},0,1`;
}

function styles(spec: TemplateSpec) {
  const hs = spec.hook;
  const cs = spec.captions;
  const hookMargin = Math.round((OUT_W * (1 - hs.maxWidthPct / 100)) / 2);
  const capMargin = Math.round((OUT_W * (1 - cs.maxWidthPct / 100)) / 2);
  const hookStyle = hs.box
    ? styleLine("Hook", {
        font: hs.font, size: hs.size, primary: assColor(hs.color), outline: assColor(hs.boxColor, hs.boxOpacity),
        back: assColor("#000000", 0), borderStyle: 3, outlineW: hs.boxPadding, shadow: 0, marginLR: hookMargin,
      })
    : styleLine("Hook", {
        font: hs.font, size: hs.size, primary: assColor(hs.color), outline: assColor(hs.outlineColor),
        back: assColor("#000000", 0.6), borderStyle: 1, outlineW: hs.outlineWidth, shadow: hs.shadow, marginLR: hookMargin,
      });
  const capStyle = styleLine("Caption", {
    font: cs.font, size: cs.size, primary: assColor(cs.color), outline: assColor(cs.outlineColor),
    back: assColor("#000000", 0.6), borderStyle: 1, outlineW: cs.outlineWidth, shadow: cs.shadow, marginLR: capMargin,
  });
  return [hookStyle, capStyle];
}

function header(spec: TemplateSpec, events: string[]) {
  return [
    "[Script Info]",
    "; Generat de AppMaxing",
    "ScriptType: v4.00+",
    `PlayResX: ${OUT_W}`,
    `PlayResY: ${OUT_H}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...styles(spec),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");
}

export function buildAss(args: {
  spec: TemplateSpec;
  hooks: HookEvent[];
  lines: CaptionLine[];
  highlightColor?: string | null;
  durationMs: number;
}): string {
  const { spec, hooks, lines, durationMs } = args;
  const hs = spec.hook;
  const cs = spec.captions;

  const events: string[] = [];

  if (hs.enabled) {
    const x = OUT_W / 2;
    const y = Math.round(hs.y * OUT_H);
    for (const h of hooks) {
      if (!h.text.trim()) continue;
      const { body } = hookBody(spec, h.text, "final");
      const start = Math.max(0, h.startMs);
      const end = Math.min(durationMs, h.endMs);
      if (end <= start) continue;
      let tags = `\\pos(${x},${y})`;
      if (hs.animation === "pop") tags += `\\fscx70\\fscy70\\t(0,160,\\fscx108\\fscy108)\\t(160,260,\\fscx100\\fscy100)`;
      if (hs.animation === "fade") tags += `\\fad(220,160)`;
      if (hs.animation === "slide") tags = `\\move(${x},${y + 90},${x},${y},0,240)\\fad(180,120)`;
      events.push(`Dialogue: 1,${assTime(start)},${assTime(end)},Hook,,0,0,0,,{${tags}}${body}`);
    }
  }

  if (cs.enabled) {
    const x = OUT_W / 2;
    const y = Math.round(cs.y * OUT_H);
    const hl = assInlineColor(args.highlightColor ?? cs.highlightColor);
    const base = assInlineColor(cs.color);
    for (const line of lines) {
      const words = line.words.map((w) => assText(cs.uppercase ? w.text.toUpperCase() : w.text));
      line.words.forEach((w, i) => {
        const start = i === 0 ? line.start : w.start;
        const end = i === line.words.length - 1 ? line.end : line.words[i + 1].start;
        if (end <= start) return;
        const pop = cs.pop && i === 0 ? `\\fscx88\\fscy88\\t(0,90,\\fscx100\\fscy100)` : "";
        const body = words
          .map((t, j) => (j === i ? `{\\c${hl}}${t}{\\c${base}}` : t))
          .join(" ");
        events.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Caption,,0,0,0,,{\\pos(${x},${y})${pop}}${body}`);
      });
    }
  }

  return header(spec, events);
}

export function resolveHookEvents(hooks: HookItem[], texts: Record<string, string>, durationMs: number): HookEvent[] {
  return hooks.map((h) => ({
    text: texts[h.id] ?? h.text,
    startMs: h.startMs,
    endMs: h.endMs ?? durationMs,
  }));
}
