import type { TemplateSpec, HookItem } from "./template-schema";
import type { AiRecipe } from "./ai-influencer";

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
  ai?: AiRecipe; // reluare AI Influencer: montaj, sunet, subtitrari puse la loc
  repurposed?: boolean; // varianta noua la fiecare upload (taiere aleatoare + mici modificari)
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
  repurpose?: boolean;
};

/** Textul hook-ului pus automat la un edit nou; e inlocuit de overlay-urile workspace-ului cand exista. */
export const PLACEHOLDER_HOOK = "Wait until you see this";

/** Cat se taie la final cand e pornit repurposing-ul: 0.2s, 0.3s ... 1s. */
export const REPURPOSE_TRIM_STEPS_MS = [200, 300, 400, 500, 600, 700, 800, 900, 1000];

/**
 * Parametri unici, dar reproductibili, pentru (video, Pagina).
 * Aceleasi intrari dau mereu aceleasi valori.
 */
export function generateVariant(args: {
  videoId: string;
  page: VariantPage;
  spec: TemplateSpec;
  hooks: HookItem[];
  /** Overlay-urile workspace-ului pentru Pagina asta (account overlays). */
  accountOverlays?: string[];
  /** Overlay-urile fixate pe clip (content overlays); au prioritate fata de cele de cont. */
  contentOverlays?: string[];
  /** Cu repurposing pornit: valoare noua la fiecare randare, ca fiecare upload sa fie alt fisier. */
  nonce?: string;
}): VariantParams {
  const { videoId, page, spec, hooks } = args;
  const repurpose = !!page.repurpose;
  const seed = `${videoId}:${page.id}:${page.variantSalt}${repurpose ? `:${args.nonce ?? "r"}` : ""}`;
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
  let trimStartMs = Math.round(between(0, v.trimMaxMs));
  let trimEndMs = Math.round(between(0, v.trimMaxMs));
  const palette = spec.captions.highlightPalette;
  const paletteRoll = rnd();
  const captionHighlight =
    v.rotateCaptionColor && palette.length > 0 ? palette[Math.floor(paletteRoll * palette.length)] : null;

  const content = (args.contentOverlays ?? []).map((t) => t.trim()).filter(Boolean);
  const account = content.length ? [] : (args.accountOverlays ?? []).map((t) => t.trim()).filter(Boolean);
  const hookTexts: Record<string, string> = {};
  hooks.forEach((h, i) => {
    const roll = rnd();
    // Primul hook poate lua text din pool-ul Paginii si din overlay-urile workspace-ului; restul doar din variantele lui.
    const extra = i === 0 ? [...content, ...page.hookPool, ...account] : [];
    const own = h.text.trim() === PLACEHOLDER_HOOK && extra.length ? [] : [h.text];
    const options = [...new Set([...own, ...h.variants, ...extra].map((t) => t.trim()).filter(Boolean))];
    hookTexts[h.id] = options.length ? options[Math.floor(roll * options.length)] : h.text;
    // Randomizer: hook-ul apare doar pe o parte din videouri. Zar separat, ca restul variantei sa nu se schimbe.
    if (h.chance != null && h.chance < 1 && prng(hash32(`${seed}:chance:${h.id}`))() >= h.chance) hookTexts[h.id] = "";
  });

  // Repurposing: taiem 0.2-1s de la final, putin de la inceput si fortam mici diferente de viteza, zoom si culoare,
  // ca platforma sa vada fiecare upload ca video nou.
  let rz = zoom, rs = speed, rb = brightness, rsat = saturation;
  if (repurpose) {
    trimEndMs = REPURPOSE_TRIM_STEPS_MS[Math.floor(rnd() * REPURPOSE_TRIM_STEPS_MS.length)];
    trimStartMs = Math.round(between(0, 250) / 10) * 10;
    const sign = rnd() < 0.5 ? -1 : 1;
    rs = round(1 + sign * between(0.01, 0.03), 3);
    rz = round(Math.max(zoom, between(1.015, 1.05)));
    rb = round(between(-0.025, 0.025), 3);
    rsat = round(1 + between(-0.04, 0.06), 3);
  }

  return {
    seed,
    zoom: rz,
    offsetX: rz > 1 && zoomRoom === 0 ? round(between(-1, 1) * 0.5) : offsetX,
    offsetY: rz > 1 && zoomRoom === 0 ? round(between(-1, 1) * 0.3) : offsetY,
    speed: rs,
    brightness: rb,
    contrast,
    saturation: rsat,
    mirror,
    trimStartMs,
    trimEndMs,
    captionHighlight,
    hookTexts,
    ...(repurpose ? { repurposed: true } : {}),
  };
}
