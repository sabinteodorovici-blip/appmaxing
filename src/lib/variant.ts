import type { TemplateSpec, HookItem } from "./template-schema";

export type VariantParams = {
  seed: string;
  zoom: number; // multiplicator peste zoom-ul din crop
  offsetX: number; // deplasare adaugata la offsetX din crop (-1..1)
  offsetY: number;
  speed: number;
  brightness: number;
  contrast: number;
  saturation: number;
  mirror: boolean;
  trimStartMs: number; // taiat in plus la inceput
  trimEndMs: number; // taiat in plus la final
  captionHighlight: string | null;
  hookTexts: Record<string, string>; // hookId -> text ales
};

export const IDENTITY_VARIANT: VariantParams = {
  seed: "master",
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  speed: 1,
  brightness: 0,
  contrast: 1,
  saturation: 1,
  mirror: false,
  trimStartMs: 0,
  trimEndMs: 0,
  captionHighlight: null,
  hookTexts: {},
};

/** Hash FNV-1a pe 32 biti, stabil intre Node si browser. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** PRNG determinist (mulberry32). */
export function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

export type VariantPage = {
  id: string;
  variantSalt: string;
  hookPool: string[];
  allowMirror: boolean;
};

/**
 * Parametri unici, dar reproductibili, pentru (video, Pagina).
 * Aceleasi intrari dau mereu aceleasi valori.
 */
export function generateVariant(args: {
  videoId: string;
  page: VariantPage;
  spec: TemplateSpec;
  hooks: HookItem[];
}): VariantParams {
  const { videoId, page, spec, hooks } = args;
  const seed = `${videoId}:${page.id}:${page.variantSalt}`;
  const rnd = prng(hash32(seed));
  const v = spec.variation;
  const between = (lo: number, hi: number) => lo + (hi - lo) * rnd();

  const zoom = round(between(1, v.zoomMax));
  const zoomRoom = zoom - 1;
  const offsetX = round(zoomRoom > 0 ? between(-1, 1) * 0.6 : 0);
  const offsetY = round(zoomRoom > 0 ? between(-1, 1) * 0.4 : 0);
  const speed = round(1 + between(-v.speedDelta, v.speedDelta), 3);
  const brightness = round(between(-v.colorJitter, v.colorJitter), 3);
  const contrast = round(1 + between(-v.colorJitter, v.colorJitter * 1.3), 3);
  const saturation = round(1 + between(-v.colorJitter * 1.5, v.colorJitter * 2.5), 3);
  const mirrorRoll = rnd();
  const mirror = v.allowMirror && page.allowMirror && mirrorRoll < 0.5;
  const trimStartMs = Math.round(between(0, v.trimMaxMs));
  const trimEndMs = Math.round(between(0, v.trimMaxMs));
  const palette = spec.captions.highlightPalette;
  const paletteRoll = rnd();
  const captionHighlight =
    v.rotateCaptionColor && palette.length > 0 ? palette[Math.floor(paletteRoll * palette.length)] : null;

  const hookTexts: Record<string, string> = {};
  hooks.forEach((h, i) => {
    const roll = rnd();
    // Primul hook poate lua text din pool-ul Paginii; restul doar din variantele hook-ului.
    const options = [h.text, ...h.variants, ...(i === 0 ? page.hookPool : [])]
      .map((t) => t.trim())
      .filter(Boolean);
    hookTexts[h.id] = options.length ? options[Math.floor(roll * options.length)] : h.text;
  });

  return {
    seed,
    zoom,
    offsetX,
    offsetY,
    speed,
    brightness,
    contrast,
    saturation,
    mirror,
    trimStartMs,
    trimEndMs,
    captionHighlight,
    hookTexts,
  };
}
