import { describe, expect, it } from "vitest";
import { findBoxes, notoName, probeColor, splitEmoji } from "@/server/media/emoji";
import { buildAss, buildHookProbeAss } from "@/server/media/ass/build";
import { defaultSpec } from "@/lib/template-schema";

describe("emoji pe hook-uri", () => {
  it("separa emoji-urile de text, inclusiv secvente ZWJ si nuante de piele", () => {
    const parts = splitEmoji("Gym bro 🏋️‍♂️ energy 💪🏽🐶");
    expect(parts.filter((p) => p.kind === "emoji").map((p) => p.text)).toEqual(["🏋️‍♂️", "💪🏽", "🐶"]);
    expect(splitEmoji("no emoji here")).toEqual([{ kind: "text", text: "no emoji here" }]);
  });

  it("numele fisierului Noto scoate FE0F", () => {
    expect(notoName("💪")).toBe("emoji_u1f4aa.png");
    expect(notoName("🏋️")).toBe("emoji_u1f3cb.png");
    expect(notoName("❄️")).toBe("emoji_u2744.png");
    expect(notoName("🏋️‍♂️")).toBe("emoji_u1f3cb_200d_2642.png");
  });

  it("in ASS emoji-ul devine patrat invizibil, nu text", () => {
    const spec = defaultSpec();
    const ass = buildAss({ spec, hooks: [{ text: "Hit the gym 💪", startMs: 0, endMs: 2000 }], lines: [], durationMs: 4000 });
    const line = ass.split("\n").find((l) => l.startsWith("Dialogue"))!;
    expect(line).not.toContain("💪");
    expect(line).toContain("\\p1}m 0 0 l");
    expect(line).toContain("\\1a&HFF&");
    const probe = buildHookProbeAss(spec, "Hit the gym 💪🐶");
    expect(probe).toContain(probeColor(0).ass);
    expect(probe).toContain(probeColor(1).ass);
  });

  it("gaseste patratele colorate intr-un cadru", () => {
    const w = 20, h = 10;
    const buf = Buffer.alloc(w * h * 3);
    const paint = (x0: number, y0: number, s: number, i: number) => {
      const c = probeColor(i);
      for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) buf.set([c.r, c.g, c.b], (y * w + x) * 3);
    };
    paint(2, 2, 4, 0);
    paint(8, 3, 5, 1);
    expect(findBoxes(buf, w, h, 3)).toEqual([{ x: 2, y: 2, w: 4, h: 4 }, { x: 8, y: 3, w: 5, h: 5 }, null]);
  });
});

describe("nume emoji Apple", () => {
  it("incearca forma cu si fara FE0F", async () => {
    const { appleNames } = await import("@/server/media/emoji");
    expect(appleNames("💪")).toEqual(["1f4aa.png", "1f4aa-fe0f.png"]);
    expect(appleNames("❄️")).toEqual(["2744-fe0f.png", "2744.png"]);
  });
});
