/**
 * Raportul zilnic al Paginilor: ultimele 24h (00:00-00:00 ora Romaniei).
 * Cifrele se iau live din Meta (merge si cu Mac-ul inchis, ruleaza pe Vercel prin MCP).
 * Eligibilitatea la recomandari NU exista in API: o trimite Claude dupa ce o citeste in Chrome
 * (Professional dashboard > Status > Page recommendation); daca lipseste, raportul arata ultima valoare stiuta.
 */
import { and, desc, gte, inArray, lt } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { decrypt } from "../meta/crypto";
import { graphGet } from "../meta/graph";
import { getAlertsConfig, lastAlertsRun } from "./alerts";
import { listPages, type Page } from "./pages";
import { read, write } from "./settings";

const { postTargets, workers, pageStatsDaily } = schema;
export const REPORT_TZ = "Europe/Bucharest";
const DAY = 86_400_000;

// ---------- timp ----------

function tzOffset(t: number, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** Miezul noptii (ora din `tz`) cel mai recent, <= t. */
export function lastMidnight(t: number, tz = REPORT_TZ) {
  const local = new Date(t + tzOffset(t, tz));
  const dayUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  let m = dayUtc - tzOffset(dayUtc, tz);
  m = dayUtc - tzOffset(m, tz); // corectie in zilele cu schimbare de ora
  return m > t ? m - DAY : m;
}

export function fmtLocal(t: number, tz = REPORT_TZ) {
  return new Intl.DateTimeFormat("ro-RO", { timeZone: tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t)).replace(", ", " ");
}

// ---------- Meta ----------

type Insight = { data?: Array<{ name: string; values?: Array<{ value: number; end_time?: string }>; total_value?: { value: number } }> };

async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/** Suma valorilor zilnice ale unei metrici in fereastra (null daca Meta nu o da). */
async function dailySum(path: string, metric: string, params: Record<string, string>, token: string) {
  const r = await safe(() => graphGet<Insight>(path, { ...params, metric }, token));
  const row = r?.data?.[0];
  if (!row) return null;
  if (row.total_value?.value != null) return row.total_value.value;
  if (!row.values?.length) return null;
  return row.values.reduce((s, v) => s + (typeof v.value === "number" ? v.value : 0), 0);
}

type Live = { followers: number | null; views: number | null; reach: number | null; integrity: string | null };

async function liveStats(p: Page, from: number, to: number): Promise<Live & { error?: string }> {
  if (!p.externalId || !p.accessTokenEnc || p.tokenStatus !== "ok") return { followers: p.followers, views: null, reach: null, integrity: null };
  let token: string;
  try {
    token = decrypt(p.accessTokenEnc);
  } catch {
    return { followers: p.followers, views: null, reach: null, integrity: null, error: "token nedecriptabil" };
  }
  const since = String(Math.floor(from / 1000));
  const until = String(Math.floor(to / 1000));
  const path = `${p.externalId}/insights`;
  if (p.platform === "instagram") {
    const params = { period: "day", metric_type: "total_value", since, until };
    const [info, views, reach] = await Promise.all([
      safe(() => graphGet<{ followers_count?: number }>(p.externalId!, { fields: "followers_count" }, token)),
      dailySum(path, "views", params, token),
      dailySum(path, "reach", params, token),
    ]);
    return { followers: info?.followers_count ?? p.followers, views, reach, integrity: null };
  }
  const params = { period: "day", since, until };
  const [info, views, reach, status] = await Promise.all([
    safe(() => graphGet<{ followers_count?: number; fan_count?: number }>(p.externalId!, { fields: "followers_count,fan_count" }, token)),
    dailySum(path, "page_media_view", params, token),
    dailySum(path, "page_total_media_view_unique", params, token),
    // Page Integrity API: cere pages_manage_metadata; fara ea intoarce eroare si raportul o sare.
    safe(() => graphGet<{ status?: string }>(`${p.externalId}/page_status`, {}, token)),
  ]);
  return { followers: info?.followers_count ?? info?.fan_count ?? p.followers, views, reach, integrity: status?.status ?? null };
}

// ---------- eligibilitate (din Chrome) ----------

export type EligibilityInput = { page: string; recommendation: string; monetization?: string | null };
type EligibilityStore = Record<string, { recommendation: string; monetization: string | null; at: number }>;
const ELIG_KEY = "dailyReport:eligibility";
const SNAP_KEY = "dailyReport:snapshot";

function matchPage(all: Page[], ref: string) {
  const r = ref.trim().toLowerCase();
  return all.find((p) => p.id === ref || p.externalId === ref) ?? all.find((p) => p.name.trim().toLowerCase() === r) ?? null;
}

/** Verdict simplu din textul Meta ("Recommendable", "Not recommendable", "Some content isn't recommended"...). */
export function isRecommendable(text: string | null | undefined) {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/\bnot\b|isn't|can't|cannot|limited|restrict|ineligible|not eligible/.test(t)) return false;
  return /recommendable|eligible|recommended|no issues/.test(t) ? true : null;
}

// ---------- raport ----------

export type PageReport = {
  id: string;
  name: string;
  platform: string;
  workspaceId: string | null;
  tokenStatus: string;
  followers: number | null;
  followersDelta: number | null;
  views: number | null;
  reach: number | null;
  reelViews: number;
  published: number;
  failed: number;
  failedErrors: string[];
  upcoming24h: number;
  integrity: string | null;
  recommendation: string | null;
  monetization: string | null;
  eligibilityCheckedAt: string | null;
  eligibilityFresh: boolean;
  ok: boolean;
  problems: string[];
};

export type DailyReport = {
  window: { from: string; to: string; label: string };
  worker: { online: boolean; lastSeen: string | null };
  /** Alertele Telegram au pornit candva, dar n-au mai rulat de peste o ora. */
  alertsStopped: boolean;
  totals: { pages: number; published: number; failed: number; views: number; reach: number; followersDelta: number; problems: number };
  eligibilityChecked: boolean;
  pages: PageReport[];
  text: string;
};

const tokenLabel: Record<string, string> = { invalid: "Login expired", no_permission: "fara permisiuni", missing: "Pagina lipsa din cont", none: "neconectata" };

export async function buildDailyReport(opts: { endAt?: number; eligibility?: EligibilityInput[]; saveSnapshot?: boolean; now?: number } = {}): Promise<DailyReport> {
  const now = opts.now ?? Date.now();
  const to = opts.endAt ?? lastMidnight(now);
  const from = to - DAY;
  const db = getDb();

  const all = (await listPages(true)).filter((p) => p.platform === "facebook" || p.platform === "instagram");
  const ids = all.map((p) => p.id);

  // Eligibilitate: salveaza ce a trimis Claude acum, apoi citeste ultima stare stiuta.
  const elig: EligibilityStore = (await read<EligibilityStore>(ELIG_KEY)) ?? {};
  const unmatched: string[] = [];
  for (const e of opts.eligibility ?? []) {
    const p = matchPage(all, e.page);
    if (!p) {
      unmatched.push(e.page);
      continue;
    }
    elig[p.id] = { recommendation: e.recommendation, monetization: e.monetization ?? null, at: now };
  }
  if (opts.eligibility?.length) await write(ELIG_KEY, elig);

  const targets = ids.length
    ? await db
        .select()
        .from(postTargets)
        .where(and(inArray(postTargets.pageId, ids), gte(postTargets.scheduledAt, from - DAY), lt(postTargets.scheduledAt, now + DAY)))
    : [];
  const published = targets.filter((t) => t.status === "published" && t.publishedAt != null && t.publishedAt >= from && t.publishedAt < to);
  const failed = targets.filter((t) => t.status === "failed" && t.scheduledAt != null && t.scheduledAt >= from && t.scheduledAt < to);
  const upcoming = targets.filter((t) => t.status === "scheduled" && t.scheduledAt != null && t.scheduledAt >= now && t.scheduledAt < now + DAY);

  // Urmaritori: comparam cu poza facuta la raportul precedent (sau cu cifra zilnica din sync).
  const snap = (await read<{ at: number; followers: Record<string, number | null> }>(SNAP_KEY)) ?? null;
  const prevDaily = ids.length
    ? await db
        .select()
        .from(pageStatsDaily)
        .where(and(inArray(pageStatsDaily.pageId, ids), lt(pageStatsDaily.day, new Date(to).toISOString().slice(0, 10))))
        .orderBy(desc(pageStatsDaily.day))
    : [];
  const prevFollowers = (id: string) => {
    if (snap && now - snap.at < 3 * DAY && snap.followers[id] != null) return snap.followers[id];
    return prevDaily.find((r) => r.pageId === id)?.followers ?? null;
  };

  const live = await Promise.all(all.map((p) => liveStats(p, from, to)));

  const [w] = await db.select().from(workers).orderBy(desc(workers.lastSeen)).limit(1);
  const workerOnline = !!w && now - w.lastSeen < 5 * 60_000;

  const alertsAt = await lastAlertsRun();
  const alertsStopped = !!alertsAt && now - alertsAt > 3600_000 && (await getAlertsConfig()).enabled;

  const pages: PageReport[] = all.map((p, i) => {
    const l = live[i];
    const pub = published.filter((t) => t.pageId === p.id);
    const fail = failed.filter((t) => t.pageId === p.id);
    const prev = prevFollowers(p.id);
    const e = elig[p.id];
    const fresh = !!e && now - e.at < 26 * 3600_000;
    const problems: string[] = [];
    if (p.tokenStatus !== "ok") problems.push(tokenLabel[p.tokenStatus] ?? p.tokenStatus);
    if (fail.length) problems.push(`${fail.length} postari esuate`);
    if (l.integrity && l.integrity !== "ok") problems.push(`status Meta: ${l.integrity}`);
    if (e && isRecommendable(e.recommendation) === false) problems.push(`recomandari: ${e.recommendation}`);
    return {
      id: p.id,
      name: p.name,
      platform: p.platform,
      workspaceId: p.workspaceId,
      tokenStatus: p.tokenStatus,
      followers: l.followers,
      followersDelta: l.followers != null && prev != null ? l.followers - prev : null,
      views: l.views,
      reach: l.reach,
      reelViews: pub.reduce((s, t) => s + (t.views ?? 0), 0),
      published: pub.length,
      failed: fail.length,
      failedErrors: [...new Set(fail.map((t) => (t.error ?? "eroare necunoscuta").slice(0, 120)))],
      upcoming24h: upcoming.filter((t) => t.pageId === p.id).length,
      integrity: l.integrity,
      recommendation: e?.recommendation ?? null,
      monetization: e?.monetization ?? null,
      eligibilityCheckedAt: e ? new Date(e.at).toISOString() : null,
      eligibilityFresh: fresh,
      ok: problems.length === 0,
      problems,
    };
  });

  if (opts.saveSnapshot ?? true) {
    await write(SNAP_KEY, { at: now, followers: Object.fromEntries(pages.map((p) => [p.id, p.followers])) });
  }

  const sum = (f: (p: PageReport) => number | null) => pages.reduce((s, p) => s + (f(p) ?? 0), 0);
  const totals = {
    pages: pages.length,
    published: sum((p) => p.published),
    failed: sum((p) => p.failed),
    views: sum((p) => p.views),
    reach: sum((p) => p.reach),
    followersDelta: sum((p) => p.followersDelta),
    problems: pages.filter((p) => !p.ok).length,
  };
  const eligibilityChecked = (opts.eligibility?.length ?? 0) > 0;
  const label = `${fmtLocal(from)} - ${fmtLocal(to)}`;
  const report: Omit<DailyReport, "text"> = {
    window: { from: new Date(from).toISOString(), to: new Date(to).toISOString(), label },
    worker: { online: workerOnline, lastSeen: w ? new Date(w.lastSeen).toISOString() : null },
    alertsStopped,
    totals,
    eligibilityChecked,
    pages,
  };
  return { ...report, text: reportText(report, unmatched) };
}

const n = (v: number | null) => (v == null ? "?" : v.toLocaleString("ro-RO"));
const signed = (v: number | null) => (v == null ? "" : v > 0 ? ` (+${v})` : v < 0 ? ` (${v})` : " (=)");

export function reportText(r: Omit<DailyReport, "text">, unmatched: string[] = []) {
  const L: string[] = [];
  L.push(`📊 Raport AppMaxing ${r.window.label} (ora RO)`);
  L.push(
    r.worker.online
      ? "Worker Mac: online"
      : `⚠️ Worker Mac: OFFLINE${r.worker.lastSeen ? ` (ultima data ${fmtLocal(Date.parse(r.worker.lastSeen))})` : ""}, postarile programate nu ies pana il pornesti`,
  );
  if (r.alertsStopped) L.push("⚠️ Alertele automate nu mai rulează de peste o oră");
  L.push(
    `Total ${r.totals.pages} Pagini: ${r.totals.published} postari iesite, ${r.totals.failed} esuate, ${n(r.totals.views)} views, ${n(r.totals.reach)} reach, urmaritori ${r.totals.followersDelta >= 0 ? "+" : ""}${r.totals.followersDelta}`,
  );
  L.push(r.totals.problems ? `⚠️ ${r.totals.problems} Pagini cu probleme` : "✅ Toate Paginile sunt ok");
  if (!r.eligibilityChecked) L.push("Recomandari: n-am putut verifica azi (Chrome de pe Mac nu era disponibil), arat ultima stare stiuta");
  L.push("");
  const sorted = [...r.pages].sort((a, b) => Number(a.ok) - Number(b.ok) || a.name.localeCompare(b.name));
  for (const p of sorted) {
    L.push(`${p.ok ? "✅" : "⚠️"} ${p.name}${p.platform === "instagram" ? " (IG)" : ""}`);
    L.push(`   views ${n(p.views)} · reach ${n(p.reach)} · urmaritori ${n(p.followers)}${signed(p.followersDelta)}`);
    L.push(`   postari: ${p.published} iesite, ${p.failed} esuate, ${p.upcoming24h} programate in 24h`);
    if (p.platform === "facebook") {
      const when = p.eligibilityCheckedAt ? Date.parse(p.eligibilityCheckedAt) : null;
      const rec = p.recommendation
        ? `${p.recommendation}${p.eligibilityFresh ? "" : ` (verificat ${fmtLocal(when!)})`}`
        : "neverificat";
      L.push(`   recomandari: ${rec}`);
    }
    for (const pr of p.problems) L.push(`   ❗ ${pr}`);
    for (const e of p.failedErrors) L.push(`   eroare: ${e}`);
  }
  if (unmatched.length) L.push("", `(Nu am gasit in AppMaxing: ${unmatched.join(", ")})`);
  return L.join("\n");
}
