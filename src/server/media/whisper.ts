import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { run } from "./run";
import type { Word } from "@/lib/types";

type WhisperJson = {
  result?: { language?: string };
  transcription?: Array<{
    offsets?: { from: number; to: number };
    text: string;
  }>;
};

/**
 * Parseaza iesirea JSON a whisper-cli rulat cu `-ml 1 -sow`, unde fiecare segment e un cuvant.
 * Segmentele care nu incep cu spatiu (ex. punctuatie sau bucati de cuvant) se lipesc de cuvantul anterior.
 */
export function parseWhisperJson(json: WhisperJson): { language: string | null; words: Word[] } {
  const words: Word[] = [];
  for (const seg of json.transcription ?? []) {
    const raw = seg.text ?? "";
    if (!raw.trim()) continue;
    if (/^\s*\[.*\]\s*$/.test(raw) || /^\s*\(.*\)\s*$/.test(raw)) continue; // [Music], (applause)
    const from = seg.offsets?.from ?? 0;
    const to = seg.offsets?.to ?? from;
    const startsNew = /^\s/.test(raw) || words.length === 0;
    if (!startsNew) {
      const prev = words[words.length - 1];
      prev.text += raw.trim();
      prev.end = Math.max(prev.end, to);
      continue;
    }
    words.push({ text: raw.trim(), start: from, end: Math.max(to, from + 40) });
  }
  return { language: json.result?.language ?? null, words };
}

export async function transcribe(wavPath: string, outBase: string, signal?: AbortSignal) {
  if (!fs.existsSync(config.whisperModel)) {
    throw new Error(
      `Modelul Whisper lipseste (${config.whisperModel}). Ruleaza scripts/setup-mac.sh sau seteaza WHISPER_MODEL.`,
    );
  }
  fs.mkdirSync(path.dirname(outBase), { recursive: true });
  await run(
    config.whisperBin,
    [
      "-m", config.whisperModel,
      "-f", wavPath,
      "-l", config.whisperLanguage,
      "-t", String(config.whisperThreads),
      "-ml", "1",
      "-sow",
      "-oj",
      "-of", outBase,
      "-np",
    ],
    { signal },
  );
  const json = JSON.parse(fs.readFileSync(`${outBase}.json`, "utf8")) as WhisperJson;
  return parseWhisperJson(json);
}
