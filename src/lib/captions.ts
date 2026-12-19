import type { Word } from "./types";

export type CaptionLine = {
  start: number; // ms, timp de iesire
  end: number;
  words: Word[]; // timpi de iesire
};

/**
 * Transforma timpul original al unui cuvant in timp de iesire, dupa trim si viteza.
 */
export function mapWords(words: Word[], trimStartMs: number, trimEndMs: number | null, speed: number): Word[] {
  const end = trimEndMs ?? Number.POSITIVE_INFINITY;
  return words
    .filter((w) => w.end > trimStartMs && w.start < end && w.text.trim())
    .map((w) => ({
      text: w.text.trim(),
      start: Math.max(0, (Math.max(w.start, trimStartMs) - trimStartMs) / speed),
      end: Math.max(0, (Math.min(w.end, end) - trimStartMs) / speed),
    }))
    .map((w) => ({ ...w, end: Math.max(w.end, w.start + 40) }));
}

const SENTENCE_END = /[.!?]$/;

/** Grupeaza cuvintele in linii scurte, pentru subtitrari in stil short-form. */
export function groupLines(words: Word[], maxWords: number, maxLineMs: number): CaptionLine[] {
  const lines: CaptionLine[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) lines.push({ start: cur[0].start, end: cur[cur.length - 1].end, words: cur });
    cur = [];
  };
  for (const w of words) {
    if (cur.length) {
      const first = cur[0];
      const prev = cur[cur.length - 1];
      const gap = w.start - prev.end;
      if (cur.length >= maxWords || w.end - first.start > maxLineMs || gap > 600 || SENTENCE_END.test(prev.text)) {
        flush();
      }
    }
    cur.push(w);
  }
  flush();
  // Lipim liniile intre ele cand pauza e mica, ca subtitrarea sa nu clipeasca.
  for (let i = 0; i < lines.length - 1; i++) {
    const gap = lines[i + 1].start - lines[i].end;
    if (gap > 0 && gap < 300) lines[i].end = lines[i + 1].start;
  }
  return lines;
}
