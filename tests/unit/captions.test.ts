import { describe, expect, it } from "vitest";
import { groupLines, mapWords } from "@/lib/captions";
import { cropRect } from "@/lib/crop";
import { buildAss } from "@/server/media/ass/build";
import { assColor, assTime } from "@/server/media/ass/format";
import { defaultSpec } from "@/lib/template-schema";
import { parseWhisperJson } from "@/server/media/whisper";
import { escapeFilterValue } from "@/server/media/ffmpeg";

const words = [
  { text: "This", start: 0, end: 200 },
  { text: "is", start: 220, end: 300 },
  { text: "insane.", start: 320, end: 700 },
  { text: "Look", start: 1500, end: 1700 },
  { text: "at", start: 1720, end: 1800 },
  { text: "this", start: 1820, end: 2000 },
  { text: "product", start: 2020, end: 2500 },
];

describe("subtitrari", () => {
  it("grupeaza pe propozitii si numar maxim de cuvinte", () => {
    const lines = groupLines(words, 3, 1400);
    expect(lines.map((l) => l.words.map((w) => w.text).join(" "))).toEqual(["This is insane.", "Look at this", "product"]);
  });

  it("aplica trim si viteza", () => {
    const m = mapWords(words, 1000, null, 2);
    expect(m[0]).toMatchObject({ text: "Look", start: 250, end: 350 });
    expect(m).toHaveLength(4);
  });

  it("genereaza ASS cu highlight per cuvant", () => {
    const spec = defaultSpec();
    const lines = groupLines(words, 3, 1400);
    const ass = buildAss({ spec, hooks: [{ text: "Hook {bad}", startMs: 0, endMs: 3000 }], lines, durationMs: 5000 });
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("Hook (bad)");
    expect(ass.match(/,Caption,/g)).toHaveLength(7);
    expect(ass).toContain(`{\\c&H3CFFB8&}THIS{\\c&HFFFFFF&}`);
  });

  it("formateaza culori si timp ASS", () => {
    expect(assColor("#B8FF3C")).toBe("&H003CFFB8");
    expect(assColor("#000000", 0.5)).toBe("&H80000000");
    expect(assTime(3723456)).toBe("1:02:03.46");
  });
});

describe("crop 9:16", () => {
  it("landscape 1920x1080 centrat", () => {
    expect(cropRect(1920, 1080, 1, 0, 0)).toEqual({ x: 657, y: 0, w: 606, h: 1080 });
  });
  it("deja vertical ramane intreg", () => {
    expect(cropRect(1080, 1920, 1, 0, 0)).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
  });
  it("offset si zoom raman in cadru", () => {
    const r = cropRect(1920, 1080, 1.5, 1, -1);
    expect(r.x + r.w).toBeLessThanOrEqual(1920);
    expect(r.y).toBe(0);
  });
});

describe("whisper", () => {
  it("lipeste punctuatia si sare peste [Music]", () => {
    const r = parseWhisperJson({
      result: { language: "en" },
      transcription: [
        { offsets: { from: 0, to: 300 }, text: " Hello" },
        { offsets: { from: 300, to: 320 }, text: "," },
        { offsets: { from: 400, to: 800 }, text: " world" },
        { offsets: { from: 900, to: 1500 }, text: " [Music]" },
      ],
    });
    expect(r.words).toEqual([
      { text: "Hello,", start: 0, end: 320 },
      { text: "world", start: 400, end: 800 },
    ]);
  });
});

describe("escapare filtre", () => {
  it("escapeaza doua niveluri", () => {
    expect(escapeFilterValue("/a b/c:d.ass")).toBe("/a b/c\\\\:d.ass");
  });
});
