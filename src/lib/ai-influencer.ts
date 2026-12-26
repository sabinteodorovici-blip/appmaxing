/**
 * Regulile pentru conturile AI Influencer (personaj AI, ex. Dede Mehmet), fara baza de date, ca sa fie testabile.
 *
 * Un reel original care prinde (views >= prag in primele 7 zile) se reia o singura data pe acelasi cont,
 * cel mai devreme la 7 zile dupa postare, intr-o versiune noua facuta gratis din ffmpeg.
 */
import { hash32, prng } from "./variant";

export const DAY_MS = 86_400_000;
/** Reluarea vine la 7 zile dupa originalul de pe acelasi cont; tot atat dureaza si fereastra de views. */
export const REPOST_AFTER_DAYS = 7;
/** Cat dupa ziua 7 o citire mai spune sigur cate views erau in ziua 7. */
export const GRACE_MS = DAY_MS;
export const AI_REPOST_PREFIX = "[AI Repurpose] ";

/* ---------------------------------------------------------------- setari */

export type AiSettings = {
  /** Autopilotul de reluari. Marcarea contului NU il porneste. */
  autopilot: boolean;
  /** De la cate views in 7 zile se considera ca un clip a prins. */
  minViews: number;
  /** Doar reel-urile postate dupa momentul asta conteaza (ex. dupa un rebranding). */
  countFrom: number;
  mirror: boolean;
  montage: boolean;
  info: boolean;
  sound: boolean;
};

export const DEFAULT_MIN_VIEWS = 1000;

export function aiSettings(s: Partial<AiSettings> | null | undefined): AiSettings {
  return { autopilot: false, minViews: DEFAULT_MIN_VIEWS, countFrom: 0, mirror: true, montage: true, info: true, sound: true, ...(s ?? {}) };
}

/** O linie de subtitrare, in timpul clipului original (ms). */
export type Cue = { startMs: number; endMs: number; text: string };

/** Ce stim despre un clip ca sa-l putem reface. */
export type ClipKit = {
  /** Scrisul din imagine: unknown = nu stim, deci nu oglindim. */
  text: "unknown" | "clean" | "burned";
  /** Acelasi clip, fara scris in imagine. */
  cleanVideoId: string | null;
  /** Subtitrarile de pus la loc peste varianta curata; [] = nu are nevoie, null = nu s-a spus. */
  subtitles: Cue[] | null;
  /** Informatii noi pentru ecran, scrise de noi (nu hook-uri de la competitori). */
  info: string[];
  /** Descrierea reluarii; gol = cea originala. */
  caption: string | null;
  soundAssetId: string | null;
  /** Doar vocea personajului; cu ea fundalul vechi dispare de tot. */
  voiceAssetId: string | null;
};

export const EMPTY_KIT: ClipKit = { text: "unknown", cleanVideoId: null, subtitles: null, info: [], caption: null, soundAssetId: null, voiceAssetId: null };
export const clipKit = (k: Partial<ClipKit> | null | undefined): ClipKit => ({ ...EMPTY_KIT, ...(k ?? {}) });

/* --------------------------------------------------------------- verdict */

export type Verdict = "waiting" | "caught" | "missed" | "unverified";

/**
 * A prins clipul in primele 7 zile?
 * `views7` / `views7At` = cea mai buna citire din fereastra; `views` = cifra de acum.
 * Views-urile doar cresc: sub prag acum inseamna sigur sub prag si atunci, dar peste prag tarziu nu dovedeste nimic.
 */
export function judge(a: { publishedAt: number; views: number | null; views7: number | null; views7At: number | null; minViews: number; now: number }): Verdict {
  if (a.views7 != null && a.views7 >= a.minViews) return "caught";
  const end = a.publishedAt + REPOST_AFTER_DAYS * DAY_MS;
  if (a.now < end) return "waiting";
  if (a.views7At != null && a.views7At >= end) return "missed";
  if (a.views == null) return a.now < end + GRACE_MS ? "waiting" : "unverified";
  return a.views < a.minViews ? "missed" : a.now < end + GRACE_MS ? "waiting" : "unverified";
}

/** Citirea de acum intra in fereastra de 7 zile (plus gratia)? */
export function inWindow(publishedAt: number, measuredAt: number) {
  return measuredAt <= publishedAt + REPOST_AFTER_DAYS * DAY_MS + GRACE_MS;
}

/* --------------------------------------------------------------- dubluri */

function tokens(s: string) {
  return (s.split("\n")[0] ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w && !w.startsWith("http"));
}

/** Doua descrieri incep la fel? Prinde reluarile facute din alt fisier sau postate de mana. */
export function sameCaption(a: string, b: string) {
  const x = new Set(tokens(a)), y = new Set(tokens(b));
  if (Math.min(x.size, y.size) < 3) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both) >= 0.75;
}

/* ----------------------------------------------------------- subtitrari */

function srtTime(s: string) {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(s.trim());
  if (!m) return null;
  return (Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 + Number((m[4] ?? "0").padEnd(3, "0"));
}

/** Citeste SRT / VTT. Arunca eroare la text care nu are timpi, ca o lipire gresita sa nu insemne "fara subtitrari". */
export function parseSrt(raw: string): Cue[] {
  if (!raw.trim()) return [];
  const out: Cue[] = [];
  const lines = raw.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/.exec(lines[i]);
    if (!m) continue;
    const startMs = srtTime(m[1]);
    const endMs = srtTime(m[2]);
    const text: string[] = [];
    while (i + 1 < lines.length && lines[i + 1].trim()) text.push(lines[++i].trim().replace(/<[^>]+>/g, ""));
    if (startMs == null || endMs == null || endMs <= startMs) throw new Error(`Bad subtitle timing: ${m[0].trim()}`);
    if (text.length) out.push({ startMs, endMs, text: text.join(" ").slice(0, 300) });
  }
  if (!out.length) throw new Error("No subtitles found. Paste them as SRT, with times like 00:00:01,000 --> 00:00:03,000");
  return out.sort((a, b) => a.startMs - b.startMs);
}

export function toSrt(cues: Cue[]) {
  const t = (ms: number) => {
    const p = (n: number, l = 2) => String(Math.floor(n)).padStart(l, "0");
    return `${p(ms / 3600_000)}:${p((ms / 60_000) % 60)}:${p((ms / 1000) % 60)},${p(ms % 1000, 3)}`;
  };
  return cues.map((c, i) => `${i + 1}\n${t(c.startMs)} --> ${t(c.endMs)}\n${c.text}`).join("\n\n");
}

/* --------------------------------------------------------------- montaj */

/** O bucata din clip (timp de dupa trim si viteza) cu incadrarea ei. */
export type Segment = { startMs: number; endMs: number; zoom: number; ox: number; oy: number };

const FRAME = 1000 / 30;
const toFrame = (ms: number) => Math.round(ms / FRAME) * FRAME;

/**
 * Montaj nou, cu vocea intreaga: strange pauzele lungi (cel mult 12% din clip) si schimba incadrarea
 * la fiecare 2,5-4,5 secunde. Nu muta si nu taie nimic din ce se spune.
 */
export function planMontage(a: { durationMs: number; silences: Array<{ startMs: number; endMs: number }>; seed: string; maxPunch: number }): Segment[] {
  const rnd = prng(hash32(`${a.seed}:montage`));
  const total = toFrame(a.durationMs);
  const keepEdge = 300;
  let budget = a.durationMs * 0.12;
  const kept: Array<[number, number]> = [];
  let from = 0;
  for (const s of [...a.silences].sort((x, y) => x.startMs - y.startMs)) {
    const lo = toFrame(s.startMs + keepEdge);
    // O pauza mai lunga decat ce mai avem voie sa scoatem se scurteaza doar cu atat.
    const hi = toFrame(Math.min(s.endMs - keepEdge, lo + budget));
    // Pauza de la capete ramane: acolo se taie oricum din trim.
    if (hi - lo < 300 || lo <= from || s.endMs >= total) continue;
    budget -= hi - lo;
    kept.push([from, lo]);
    from = hi;
  }
  kept.push([from, total]);
  const out: Segment[] = [];
  const add = (startMs: number, endMs: number) => {
    const punch = out.length % 2 === 1;
    const zoom = punch ? 1 + (a.maxPunch - 1) * (0.6 + 0.4 * rnd()) : 1;
    out.push({ startMs, endMs, zoom: Number(zoom.toFixed(4)), ox: punch ? Number(((rnd() - 0.5) * 0.6).toFixed(3)) : 0, oy: punch ? Number((-0.35 * rnd()).toFixed(3)) : 0 });
  };
  for (const [s, e] of kept) {
    let t = s;
    while (e - t > 5500) {
      const next = toFrame(t + 2500 + rnd() * 2000);
      add(t, next);
      t = next;
    }
    add(t, e);
  }
  return out;
}

export function montageDuration(segs: Segment[]) {
  return Math.round(segs.reduce((n, s) => n + s.endMs - s.startMs, 0));
}

/** Momentul din clip mutat in montaj; ce cade intr-o pauza scoasa ajunge la taietura. */
export function cutTime(t: number, segs: Segment[]) {
  let out = 0;
  for (const s of segs) {
    if (t <= s.startMs) return out;
    if (t < s.endMs) return out + t - s.startMs;
    out += s.endMs - s.startMs;
  }
  return out;
}

/** Subtitrarile in timpul clipului final: dupa trim, viteza si montaj. */
export function mapCues(cues: Cue[], a: { trimStartMs: number; trimEndMs: number; speed: number; segments: Segment[] | null }): Cue[] {
  const at = (ms: number) => {
    const t = (Math.min(Math.max(ms, a.trimStartMs), a.trimEndMs) - a.trimStartMs) / a.speed;
    return Math.round(a.segments ? cutTime(t, a.segments) : t);
  };
  return cues.map((c) => ({ text: c.text, startMs: at(c.startMs), endMs: at(c.endMs) })).filter((c) => c.endMs - c.startMs >= 80);
}

/** Informatiile noi, pe rand, raspandite egal pe durata clipului. */
export function infoTimes(n: number, durationMs: number) {
  const from = 1200;
  const slot = Math.max(1200, (durationMs - from - 800) / Math.max(1, n));
  return Array.from({ length: n }, (_, i) => ({ startMs: Math.round(from + i * slot), endMs: Math.round(from + i * slot + Math.min(slot - 200, 4500)) }));
}

/* ---------------------------------------------------------------- reteta */

/** Se salveaza pe randare, ca o reincercare sa dea acelasi fisier. */
export type AiRecipe = {
  montage: { maxPunch: number } | null;
  /** Clipul original, cand imaginea vine din varianta curata: de acolo se iau vocea si transcriptul. */
  originalVideoId: string | null;
  voiceAssetId: string | null;
  soundAssetId: string | null;
  subtitles: Cue[] | null;
  segments?: Segment[]; // completat de worker, dupa ce asculta pauzele
};

export type Step = { key: "mirror" | "montage" | "info" | "sound"; on: boolean; note: string };
export type CreditIdea = { key: string; text: string; answer: "approved" | "declined" | null };

type ClipInfo = { id: string; status: string; durationMs: number | null; hasAudio: boolean };

/**
 * Ce variatii gratuite se pot face pe clip si de ce lipsesc celelalte.
 * Oglindirea intoarce si scrisul din imagine, deci cere fie un clip fara scris, fie varianta curata plus subtitrarile.
 */
export function planVariation(a: { video: ClipInfo; clean: ClipInfo | null; kit: ClipKit; settings: AiSettings; sounds: string[]; voices: string[]; seed: string }) {
  const { kit, settings, video, clean } = a;
  const steps: Step[] = [];
  let useClean = false;
  let mirror = false;
  let why: string;
  /** Ce trebuie completat ca oglindirea sa fie posibila. Pana atunci reluarea asteapta. */
  let missing: string | null = null;
  if (!settings.mirror) why = "Turned off for this account.";
  else if (kit.text === "clean") [mirror, why] = [true, "No text in the picture, so it can be flipped."];
  else if (kit.text === "unknown" && !kit.cleanVideoId) [missing, why] = ["say if the clip has text burned into the picture", "Not mirrored: say first if this clip has text burned into the picture. Flipping would turn it backwards."];
  else if (!kit.cleanVideoId || !clean) [missing, why] = [kit.subtitles == null ? "the same clip without the text, and its subtitles" : "the same clip without the text", "Not mirrored: the text is burned into the picture and there is no clean version."];
  else if (clean.status !== "ready") [missing, why] = ["the clean version, which is not ready in Content yet", "Not mirrored: the clean version is not ready in Content yet."];
  else if (Math.abs((clean.durationMs ?? 0) - (video.durationMs ?? 0)) > 500) [missing, why] = ["a clean version of the same length", "Not mirrored: the clean version has a different length, so voice and subtitles would not match."];
  else if (kit.subtitles == null) [missing, why] = ["the subtitles to put back over the clean version", "Not mirrored: add the subtitles to put back over the clean version."];
  else [mirror, useClean, why] = [true, true, kit.subtitles.length ? "Flips the clean version, then puts the subtitles back." : "Flips the clean version. No subtitles needed."];
  steps.push({ key: "mirror", on: mirror, note: why });

  steps.push({ key: "montage", on: settings.montage, note: settings.montage ? "New framing every few seconds and shorter pauses. Nothing spoken is cut." : "Turned off for this account." });

  const info = settings.info ? kit.info.filter((t) => t.trim()).slice(0, 4) : [];
  steps.push({ key: "info", on: info.length > 0, note: !settings.info ? "Turned off for this account." : info.length ? `${info.length} new ${info.length === 1 ? "line" : "lines"} on screen.` : "No new info written for this clip yet." });

  const voice = kit.voiceAssetId && a.voices.includes(kit.voiceAssetId) ? kit.voiceAssetId : null;
  const own = kit.soundAssetId && a.sounds.includes(kit.soundAssetId) ? kit.soundAssetId : null;
  const sound = settings.sound ? (own ?? (a.sounds.length ? a.sounds[hash32(`${a.seed}:sound`) % a.sounds.length] : null)) : null;
  steps.push({
    key: "sound",
    on: !!sound,
    note: !settings.sound ? "Turned off for this account."
      : !sound ? "No background sound uploaded yet."
      : voice ? "New background under the voice track. The old background is gone."
      : "New background under the voice. The old background stays underneath, because there is no voice-only track.",
  });

  const recipe: AiRecipe = {
    // Cu scris ars in imagine incadrarea stransa ar taia din litere.
    montage: settings.montage ? { maxPunch: kit.text === "clean" || useClean ? 1.12 : 1.03 } : null,
    originalVideoId: useClean ? video.id : null,
    voiceAssetId: sound ? voice : null,
    soundAssetId: sound,
    subtitles: useClean ? kit.subtitles : null,
  };
  return { steps, mirror, missing, useClean, info, recipe };
}

/** Idei care costa credite. Doar text: codul nu porneste nicio generare. */
export function creditIdeas(a: { verdict: Verdict; views: number | null; minViews: number; kit: ClipKit; answers: Record<string, "approved" | "declined"> }): CreditIdea[] {
  if (a.verdict !== "caught") return [];
  const out: Array<[string, string]> = [];
  if (a.kit.text === "burned" && !a.kit.cleanVideoId) out.push(["clean-version", "Regenerate this clip without the text burned in, so it can be mirrored."]);
  if ((a.views ?? 0) >= a.minViews * 5) out.push(["new-episode", "This one did 5x the goal. Generate a new episode on the same idea."]);
  return out.map(([key, text]) => ({ key, text, answer: a.answers[key] ?? null }));
}
