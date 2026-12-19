export const OUT_W = 1080;
export const OUT_H = 1920;

export type CropRect = { x: number; y: number; w: number; h: number };

const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

/**
 * Dreptunghiul 9:16 decupat din sursa (in pixeli sursa).
 * zoom >= 1 micsoreaza zona; offset -1..1 muta zona in spatiul ramas.
 */
export function cropRect(srcW: number, srcH: number, zoom: number, offsetX: number, offsetY: number): CropRect {
  const target = OUT_W / OUT_H;
  let w: number;
  let h: number;
  if (srcW / srcH > target) {
    h = srcH;
    w = srcH * target;
  } else {
    w = srcW;
    h = srcW / target;
  }
  w = even(w / Math.max(1, zoom));
  h = even(h / Math.max(1, zoom));
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const x = Math.round(((srcW - w) / 2) * (1 + clamp(offsetX)));
  const y = Math.round(((srcH - h) / 2) * (1 + clamp(offsetY)));
  return { x: Math.max(0, Math.min(srcW - w, x)), y: Math.max(0, Math.min(srcH - h, y)), w, h };
}
