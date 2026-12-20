import { describe, expect, it } from "vitest";
import { generateVariant } from "@/lib/variant";
import { defaultSpec } from "@/lib/template-schema";

const spec = defaultSpec();
const hooks = [{ id: "h1", text: "Original hook", variants: ["Alt A", "Alt B"], startMs: 0, endMs: 3000 }];
const page = (id: string, salt = "s1") => ({ id, variantSalt: salt, hookPool: ["Pool 1", "Pool 2"], allowMirror: false });

describe("variante per Pagina", () => {
  it("sunt deterministe", () => {
    const a = generateVariant({ videoId: "v1", page: page("p1"), spec, hooks });
    const b = generateVariant({ videoId: "v1", page: page("p1"), spec, hooks });
    expect(a).toEqual(b);
  });

  it("difera intre Pagini si raman in intervale", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const v = generateVariant({ videoId: "v1", page: page(`p${i}`), spec, hooks });
      seen.add(JSON.stringify({ ...v, seed: "" }));
      expect(v.zoom).toBeGreaterThanOrEqual(1);
      expect(v.zoom).toBeLessThanOrEqual(spec.variation.zoomMax);
      expect(Math.abs(v.speed - 1)).toBeLessThanOrEqual(spec.variation.speedDelta + 1e-9);
      expect(v.trimStartMs).toBeLessThanOrEqual(spec.variation.trimMaxMs);
      expect(v.mirror).toBe(false);
      expect(["Original hook", "Alt A", "Alt B", "Pool 1", "Pool 2"]).toContain(v.hookTexts.h1);
    }
    expect(seen.size).toBe(25);
  });

  it("salt nou = varianta noua", () => {
    const a = generateVariant({ videoId: "v1", page: page("p1", "a"), spec, hooks });
    const b = generateVariant({ videoId: "v1", page: page("p1", "b"), spec, hooks });
    expect(a.zoom).not.toBe(b.zoom);
  });

  it("randomizer: hook-ul secundar apare doar pe o parte din videouri, fara sa schimbe restul", () => {
    const withCta = [...hooks, { id: "cta", text: "Get yours here 👇🏻", variants: [], startMs: 3000, endMs: null, y: 0.77, chance: 0.5 }];
    let shown = 0;
    for (let i = 0; i < 200; i++) {
      const v = generateVariant({ videoId: `v${i}`, page: page("p1"), spec, hooks: withCta });
      const base = generateVariant({ videoId: `v${i}`, page: page("p1"), spec, hooks });
      expect(v.hookTexts.h1).toBe(base.hookTexts.h1);
      expect(v.zoom).toBe(base.zoom);
      if (v.hookTexts.cta) shown++;
    }
    expect(shown).toBeGreaterThan(70);
    expect(shown).toBeLessThan(130);
  });
});
