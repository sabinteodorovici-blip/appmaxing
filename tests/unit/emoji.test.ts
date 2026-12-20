import { describe, expect, it } from "vitest";
import { findBox, notoName, splitEmoji } from "@/server/media/emoji";
import { buildAss, buildHookProbeAss, layoutHookBlocks, resolveHookEvents } from "@/server/media/ass/build";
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
    const probe = buildHookProbeAss(spec, { text: "Hit the gym 💪🐶", startMs: 0, endMs: 1000 }, 1);
    expect(probe.match(/\\1c&HFFFFFF&\\1a&H00&/g)?.length).toBe(1);
  });

  it("gaseste patratul alb intr-un cadru gri", () => {
    const w = 20, h = 10;
    const buf = Buffer.alloc(w * h);
    for (let y = 3; y < 8; y++) for (let x = 8; x < 13; x++) buf[y * w + x] = 255;
    buf[0] = 100; // zgomot sub prag
    expect(findBox(buf, w, h)).toEqual({ x: 8, y: 3, w: 5, h: 5 });
    expect(findBox(Buffer.alloc(w * h), w, h)).toBeNull();
  });
});

describe("nume emoji Apple", () => {
  it("incearca forma cu si fara FE0F", async () => {
    const { appleNames } = await import("@/server/media/emoji");
    expect(appleNames("💪")).toEqual(["1f4aa.png", "1f4aa-fe0f.png"]);
    expect(appleNames("❄️")).toEqual(["2744-fe0f.png", "2744.png"]);
  });
});

import { fillLink, fillVars } from "@/lib/caption-variant";
describe("fillLink", () => {
  it("replaces {{link}} or drops the line", () => {
    const t = 'Comment "PUP" 👇\nClick here to get yours 👉 {{link}}';
    expect(fillLink(t, "https://x.com/p")).toBe('Comment "PUP" 👇\nClick here to get yours 👉 https://x.com/p');
    expect(fillLink(t, null)).toBe('Comment "PUP" 👇');
    expect(fillLink(t + "\n{{ link }}", "")).toBe('Comment "PUP" 👇');
  });
});
describe("fillVars", () => {
  it("fills keyword and drops missing link", () => {
    expect(fillVars('Comment "{{keyword}}" 👇\nClick 👉 {{link}}', { keyword: "PUP", link: null })).toBe('Comment "PUP" 👇');
  });

  it("hook cu || = texte separate; al doilea sub primul, la stanga", async () => {
    const spec = defaultSpec();
    const base = resolveHookEvents(
      [
        { id: "h1", text: '"Babe, stop buying weird stuff" 🙄 || Me: 😂', variants: [], startMs: 0, endMs: null },
        { id: "h2", text: "Get yours here 👇🏻", variants: [], startMs: 3000, endMs: null, y: 0.77 },
      ],
      {},
      10_000,
    );
    const hooks = await layoutHookBlocks(spec, base, async () => ({ y: 250, h: 120 }));
    expect(hooks.map((h) => h.text)).toEqual(['"Babe, stop buying weird stuff" 🙄', "Me: 😂", "Get yours here 👇🏻"]);
    expect(hooks[1]).toMatchObject({ an: 7, x: 81, y: 370 + 192 });
    const ass = buildAss({ spec, hooks, lines: [], durationMs: 10_000 });
    const lines = ass.split("\n").filter((l) => l.startsWith("Dialogue"));
    expect(lines[0]).toContain("{\\an5\\pos(540,307)}");
    expect(lines[0]).toContain("Babe, stop buying weird stuff");
    expect(lines[1]).toContain("{\\an7\\pos(81,562)}Me:");
    expect(lines[2]).toContain("0:00:03.00");
    expect(lines[2]).toContain("{\\an5\\pos(540,1478)}Get yours here");
  });
});
