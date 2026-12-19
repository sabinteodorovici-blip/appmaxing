/** Utilitare de fus orar fara dependinte (Intl), folosite de planificator si de UI. */

const fmtCache = new Map<string, Intl.DateTimeFormat>();

function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export function isValidTimezone(tz: string) {
  try {
    fmt(tz);
    return true;
  } catch {
    return false;
  }
}

export type LocalParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

export function localParts(ts: number, tz: string): LocalParts {
  const out: Record<string, number> = {};
  for (const p of fmt(tz).formatToParts(new Date(ts))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute, second: out.second };
}

/** Diferenta (ms) dintre ora locala din tz si UTC, la momentul ts. */
export function tzOffset(ts: number, tz: string) {
  const p = localParts(ts, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ts / 1000) * 1000;
}

/** Momentul UTC pentru o ora locala (zi + minute din zi) intr-un fus orar. */
export function zonedTime(year: number, month: number, day: number, minuteOfDay: number, tz: string) {
  const guess = Date.UTC(year, month - 1, day, 0, minuteOfDay);
  let ts = guess - tzOffset(guess, tz);
  // A doua trecere corecteaza trecerile la ora de vara.
  ts = guess - tzOffset(ts, tz);
  return ts;
}

/** Cheie de zi locala "YYYY-MM-DD", pentru numararea postarilor pe zi. */
export function localDayKey(ts: number, tz: string) {
  const p = localParts(ts, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function minuteOfDay(ts: number, tz: string) {
  const p = localParts(ts, tz);
  return p.hour * 60 + p.minute;
}

/** Inceputul zilei locale urmatoare, plus `minute` minute. */
export function nextLocalDayAt(ts: number, tz: string, minute: number) {
  const p = localParts(ts, tz);
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  return zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), minute, tz);
}

export function sameLocalDayAt(ts: number, tz: string, minute: number) {
  const p = localParts(ts, tz);
  return zonedTime(p.year, p.month, p.day, minute, tz);
}

export function formatMinute(m: number) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function parseMinute(s: string) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v <= 1440 ? v : null;
}

export const COMMON_TIMEZONES = [
  "Europe/Bucharest",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
];
