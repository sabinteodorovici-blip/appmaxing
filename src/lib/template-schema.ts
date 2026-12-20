import { z } from "zod";
import { FONT_NAMES } from "./fonts";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Hex color, e.g. #FFFFFF");
const font = z.enum(FONT_NAMES);

export const cropSchema = z.object({
  mode: z.enum(["center", "blurpad"]).default("center"),
  zoom: z.number().min(1).max(3).default(1),
  offsetX: z.number().min(-1).max(1).default(0),
  offsetY: z.number().min(-1).max(1).default(0),
});

export const hookStyleSchema = z.object({
  enabled: z.boolean().default(true),
  y: z.number().min(0).max(1).default(0.16), // pozitia verticala a centrului (0 = sus)
  font: font.default("TikTok Sans ExtraBold"),
  size: z.number().min(20).max(200).default(82),
  color: hex.default("#FFFFFF"),
  outlineColor: hex.default("#000000"),
  outlineWidth: z.number().min(0).max(20).default(3),
  shadow: z.number().min(0).max(10).default(0),
  box: z.boolean().default(false),
  boxColor: hex.default("#FFFFFF"),
  boxOpacity: z.number().min(0).max(1).default(1),
  boxPadding: z.number().min(0).max(60).default(22),
  uppercase: z.boolean().default(false),
  maxWidthPct: z.number().min(40).max(100).default(86),
  animation: z.enum(["none", "pop", "fade", "slide"]).default("none"),
});

export const captionStyleSchema = z.object({
  enabled: z.boolean().default(true),
  y: z.number().min(0).max(1).default(0.68),
  font: font.default("Poppins ExtraBold"),
  size: z.number().min(20).max(160).default(72),
  color: hex.default("#FFFFFF"),
  highlightColor: hex.default("#B8FF3C"),
  highlightPalette: z.array(hex).default(["#B8FF3C", "#FFD60A", "#7C5CFF", "#00E5FF"]),
  outlineColor: hex.default("#000000"),
  outlineWidth: z.number().min(0).max(20).default(5),
  shadow: z.number().min(0).max(10).default(0),
  maxWords: z.number().int().min(1).max(8).default(3),
  maxLineMs: z.number().int().min(400).max(5000).default(1400),
  uppercase: z.boolean().default(true),
  pop: z.boolean().default(true),
  maxWidthPct: z.number().min(40).max(100).default(88),
});

export const logoSchema = z.object({
  enabled: z.boolean().default(false),
  assetId: z.string().nullable().default(null),
  corner: z.enum(["tl", "tr", "bl", "br"]).default("tr"),
  sizePct: z.number().min(3).max(60).default(16),
  opacity: z.number().min(0).max(1).default(0.9),
  margin: z.number().min(0).max(300).default(48),
});

export const exportSchema = z.object({
  crf: z.number().int().min(14).max(32).default(20),
  audioBitrateK: z.number().int().min(64).max(320).default(192),
  loudnorm: z.boolean().default(true),
  fps: z.number().int().min(24).max(60).default(30),
});

export const variationSchema = z.object({
  zoomMax: z.number().min(1).max(1.15).default(1.04),
  speedDelta: z.number().min(0).max(0.1).default(0.03),
  colorJitter: z.number().min(0).max(0.1).default(0.03),
  allowMirror: z.boolean().default(false),
  trimMaxMs: z.number().int().min(0).max(1500).default(300),
  rotateCaptionColor: z.boolean().default(true),
});

export const templateSpecSchema = z.object({
  crop: cropSchema.prefault({}),
  hook: hookStyleSchema.prefault({}),
  captions: captionStyleSchema.prefault({}),
  logo: logoSchema.prefault({}),
  export: exportSchema.prefault({}),
  variation: variationSchema.prefault({}),
});

export type TemplateSpec = z.infer<typeof templateSpecSchema>;
export type HookStyle = z.infer<typeof hookStyleSchema>;
export type CaptionStyle = z.infer<typeof captionStyleSchema>;

/** Suprascrieri partiale din editor, pe acelasi format ca template-ul. */
export const editOverridesSchema = z.object({
  crop: cropSchema.partial().optional(),
  hook: hookStyleSchema.partial().optional(),
  captions: captionStyleSchema.partial().optional(),
  logo: logoSchema.partial().optional(),
  export: exportSchema.partial().optional(),
  variation: variationSchema.partial().optional(),
});
export type EditOverrides = z.infer<typeof editOverridesSchema>;

export const hookItemSchema = z.object({
  id: z.string(),
  text: z.string().max(200),
  variants: z.array(z.string().max(200)).default([]),
  startMs: z.number().int().min(0).default(0),
  endMs: z.number().int().min(0).nullable().default(null), // null = pana la final (implicit)
  // Pozitie proprie (ex. CTA jos): y = centrul pe verticala (0 = sus), null = pozitia hook-ului din stil.
  y: z.number().min(0).max(1).nullable().optional(),
  // left = aliniat la stanga, putin inauntru (ca reactiile "Me: 😂" de la competitori).
  align: z.enum(["center", "left"]).optional(),
  // Randomizer: sansa (0-1) ca textul sa apara pe un video/Pagina; lipsa = mereu.
  chance: z.number().min(0).max(1).optional(),
});
export type HookItem = z.infer<typeof hookItemSchema>;

export function defaultSpec(): TemplateSpec {
  return templateSpecSchema.parse({});
}

/** Template + suprascrieri = spec final (validat). */
export function mergeSpec(base: TemplateSpec, o: EditOverrides | null | undefined): TemplateSpec {
  if (!o) return templateSpecSchema.parse(base);
  return templateSpecSchema.parse({
    crop: { ...base.crop, ...o.crop },
    hook: { ...base.hook, ...o.hook },
    captions: { ...base.captions, ...o.captions },
    logo: { ...base.logo, ...o.logo },
    export: { ...base.export, ...o.export },
    variation: { ...base.variation, ...o.variation },
  });
}
