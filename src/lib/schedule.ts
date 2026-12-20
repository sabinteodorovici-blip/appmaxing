/**
 * Planificator anti-spam: alege ore de publicare pentru (postare, Pagina).
 * Pur si determinist (seed), ca sa poata fi testat si previzualizat.
 *
 * Reguli aplicate:
 *  - fiecare Pagina posteaza doar in fereastra ei de ore active (ora locala a Paginii);
 *  - maxim `postsPerDay` postari pe zi locala per Pagina (mai putine in zilele de incalzire, vezi WARMUP_RAMP);
 *  - pauza minima `minGapMinutes` intre doua postari ale aceleiasi Pagini (+ jitter);
 *  - pauza globala `globalGapMinutes` intre oricare doua postari, pe toate Paginile;
 *  - aceeasi postare pe mai multe Pagini e esalonata cu un interval aleator
 *    intre `staggerMinMinutes` si `staggerMaxMinutes`, in ordine aleatoare a Paginilor;
 *  - orele nu cad niciodata fix (secunde si minute aleatoare).
 */
import { hash32, prng } from "./variant";
import { localDayKey, minuteOfDay, nextLocalDayAt, sameLocalDayAt } from "./timezone";

export type PageRules = {
  id: string;
  postsPerDay: number;
  minGapMinutes: number;
  activeFrom: number; // minute din zi
  activeTo: number;
  timezone: string;
  /** Inceputul incalzirii (ms). Null = Pagina e deja incalzita, merge direct la postsPerDay. */
  warmupFrom?: number | null;
};

/**
 * Incalzirea unei Pagini noi: cate postari are voie in ziua 1, 2, 3...
 * Dupa ultima zi din lista Pagina merge la postsPerDay. Niciodata peste postsPerDay.
 * 1, 2, apoi 3 pe zi patru zile la rand, din ziua 7 tinta completa (ex. 4).
 */
export const WARMUP_RAMP = [1, 2, 3, 3, 3, 3];

function dayNumber(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** A cata zi de incalzire e momentul `at` (0 = prima zi), sau null daca incalzirea s-a terminat / nu exista. */
export function warmupDay(page: Pick<PageRules, "warmupFrom" | "timezone">, at: number): number | null {
  if (page.warmupFrom == null) return null;
  const idx = dayNumber(localDayKey(at, page.timezone)) - dayNumber(localDayKey(page.warmupFrom, page.timezone));
  if (idx >= WARMUP_RAMP.length) return null;
  return Math.max(0, idx);
}

/** Cate postari are voie Pagina in ziua locala a momentului `at` (tine cont de incalzire). */
export function dailyLimit(page: PageRules, at: number): number {
  const d = warmupDay(page, at);
  return d == null ? page.postsPerDay : Math.min(WARMUP_RAMP[d], page.postsPerDay);
}

export type GlobalRules = {
  globalGapMinutes: number;
  staggerMinMinutes: number;
  staggerMaxMinutes: number;
  gapJitterMinutes: number; // adaugat aleator peste pauza minima a Paginii
  horizonDays: number; // cat de departe cautam un loc liber
};

export const DEFAULT_GLOBAL_RULES: GlobalRules = {
  globalGapMinutes: 6,
  staggerMinMinutes: 12,
  staggerMaxMinutes: 40,
  gapJitterMinutes: 45,
  horizonDays: 60,
};

export type Slot = { pageId: string; at: number };

const MIN = 60_000;

/** Amesteca determinist (Fisher-Yates). */
export function shuffle<T>(arr: T[], rnd: () => number) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Occupancy {
  private byPage = new Map<string, number[]>();
  private all: number[] = [];
  constructor(existing: Slot[] = []) {
    existing.forEach((s) => this.add(s));
  }
  add(s: Slot) {
    const list = this.byPage.get(s.pageId) ?? [];
    list.push(s.at);
    this.byPage.set(s.pageId, list);
    this.all.push(s.at);
  }
  forPage(pageId: string) {
    return this.byPage.get(pageId) ?? [];
  }
  global() {
    return this.all;
  }
}

/** Primul moment >= `from` care respecta toate regulile pentru Pagina data. */
export function nextValidTime(page: PageRules, from: number, occ: Occupancy, rules: GlobalRules, rnd: () => number): number {
  const tz = page.timezone;
  const from0 = Math.max(page.activeFrom, 0);
  const to0 = Math.min(page.activeTo, 1440);
  if (to0 <= from0) throw new Error(`Page ${page.id}: the active hours window is empty`);
  const morningJitter = () => Math.floor(rnd() * Math.min(40, (to0 - from0) / 3)) * MIN;
  const limit = from + rules.horizonDays * 86_400_000;
  let t = from;
  for (let guard = 0; guard < 5000 && t < limit; guard++) {
    // 1. fereastra de ore active
    const m = minuteOfDay(t, tz);
    if (m < from0) {
      t = sameLocalDayAt(t, tz, from0) + morningJitter();
      continue;
    }
    if (m >= to0) {
      t = nextLocalDayAt(t, tz, from0) + morningJitter();
      continue;
    }
    // 2. limita pe zi
    const day = localDayKey(t, tz);
    const mine = occ.forPage(page.id);
    if (mine.filter((x) => localDayKey(x, tz) === day).length >= dailyLimit(page, t)) {
      t = nextLocalDayAt(t, tz, from0) + morningJitter();
      continue;
    }
    // 3. pauza minima a Paginii
    const gap = page.minGapMinutes * MIN;
    const clash = mine.find((x) => Math.abs(x - t) < gap);
    if (clash != null) {
      t = clash + gap + Math.floor(rnd() * rules.gapJitterMinutes * MIN);
      continue;
    }
    // 4. pauza globala intre oricare doua postari
    const g = rules.globalGapMinutes * MIN;
    const gclash = occ.global().find((x) => Math.abs(x - t) < g);
    if (gclash != null) {
      t = gclash + g + Math.floor(rnd() * 3 * MIN);
      continue;
    }
    return t;
  }
  throw new Error(`No free slot found for Page ${page.id} in the next ${rules.horizonDays} days`);
}

/**
 * Planifica o postare pe mai multe Pagini, pornind de la `startAt`.
 * `existing` = programarile deja facute (toate Paginile), ca sa nu se suprapuna.
 */
export function planPost(args: {
  pages: PageRules[];
  existing: Slot[];
  startAt: number;
  seed: string;
  rules?: Partial<GlobalRules>;
}): Slot[] {
  const rules = { ...DEFAULT_GLOBAL_RULES, ...args.rules };
  const rnd = prng(hash32(args.seed));
  const occ = new Occupancy(args.existing);
  const order = shuffle(args.pages, rnd);
  const out: Slot[] = [];
  // Primul post nu pleaca fix la startAt: 1-8 minute plus secunde aleatoare.
  let cursor = args.startAt + Math.floor((1 + rnd() * 7) * MIN);
  for (const page of order) {
    const at = nextValidTime(page, cursor, occ, rules, rnd) + Math.floor(rnd() * 59_000);
    const slot = { pageId: page.id, at };
    occ.add(slot);
    out.push(slot);
    const stagger = rules.staggerMinMinutes + rnd() * Math.max(0, rules.staggerMaxMinutes - rules.staggerMinMinutes);
    cursor = at + Math.floor(stagger * MIN);
  }
  return out;
}

/** Verifica o ora aleasa manual si intoarce avertismentele (nu blocheaza). */
export function checkSlot(page: PageRules, at: number, existing: Slot[], rules: Partial<GlobalRules> = {}): string[] {
  const r = { ...DEFAULT_GLOBAL_RULES, ...rules };
  const warn: string[] = [];
  const tz = page.timezone;
  const m = minuteOfDay(at, tz);
  if (m < page.activeFrom || m >= page.activeTo) warn.push("outside the Page's active hours");
  const mine = existing.filter((s) => s.pageId === page.id);
  const day = localDayKey(at, tz);
  const sameDay = mine.filter((s) => localDayKey(s.at, tz) === day).length;
  const limit = dailyLimit(page, at);
  if (sameDay >= limit) warn.push(limit < page.postsPerDay ? `over the warm-up limit of ${limit} posts that day` : `over the limit of ${page.postsPerDay} posts/day`);
  if (mine.some((s) => Math.abs(s.at - at) < page.minGapMinutes * MIN)) warn.push(`less than ${page.minGapMinutes} min from another post on this Page`);
  if (existing.some((s) => Math.abs(s.at - at) < r.globalGapMinutes * MIN)) warn.push(`less than ${r.globalGapMinutes} min from another post`);
  return warn;
}
