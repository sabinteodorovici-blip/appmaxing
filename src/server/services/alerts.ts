/**
 * Alertele de pe Telegram:
 *  - un reel de pe Paginile conectate trece de pragul de views (si cele postate manual, nu doar din AppMaxing);
 *  - o postare esueaza sau nu iese la ora ei fiindca worker-ul e oprit;
 *  - un magazin sau checkout-ul lui nu mai merge (productLink de pe workspace-uri).
 * Fiecare eveniment se anunta o singura data. Ce exista deja la prima rulare se tine minte fara mesaj.
 */
import { and, eq, gte, inArray, isNotNull, lt } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { CRON_SECRET_KEY } from "../db/cron";
import { WORKER_OFFLINE_MS, workerStatus } from "../jobs/heartbeat";
import { decrypt } from "../meta/crypto";
import { listReelViews, livePageName, type ReelViews } from "../meta/reel-views";
import { checkCheckout, checkStorefront, type CheckResult } from "../shop-check";
import { sendTelegram } from "../telegram";
import { read, write } from "./settings";

const { pages, posts, postTargets, settings, workspaces } = schema;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const CONFIG_KEY = "alerts";
const STATE_KEY = "alerts:state";
const LOCK_KEY = "alerts:lock";

export const alertsConfigInput = z
  .object({
    enabled: z.boolean(),
    viewsThreshold: z.number().int().min(1),
    /** Workspace-uri fara alerte de views si fara verificare de magazin (ex. proiecte incheiate). */
    mutedWorkspaceIds: z.array(z.string()),
  })
  .partial();
export type AlertsConfig = Required<z.infer<typeof alertsConfigInput>>;
const DEFAULT_CONFIG: AlertsConfig = { enabled: true, viewsThreshold: 5000, mutedWorkspaceIds: [] };

const VIEWS_EVERY_MS = 30 * MIN;
const CHECKOUT_EVERY_MS = HOUR;
/** Cron-ul nu cade exact la 10 minute; fara marja, un pas de 30 de minute ar deveni 40. */
const SLACK_MS = 2 * MIN;
/** O singura verificare picata poate fi un sughit de retea: anuntam de la a doua la rand. */
const FAILS_TO_ALERT = 2;
const LATE_MS = 20 * MIN;

type ShopState = { fails: number; alerted: boolean };
type State = {
  /** Paginile ale caror reel-uri vechi au fost deja trecute in `clips` fara mesaj. */
  pages: string[];
  clips: string[];
  posts: string[] | null;
  shops: Record<string, ShopState>;
  viewsAt: number;
  checkoutAt: number;
  runAt: number;
};
const emptyState = (): State => ({ pages: [], clips: [], posts: null, shops: {}, viewsAt: 0, checkoutAt: 0, runAt: 0 });

export async function getAlertsConfig(): Promise<AlertsConfig> {
  return { ...DEFAULT_CONFIG, ...((await read<Partial<AlertsConfig>>(CONFIG_KEY)) ?? {}) };
}

export async function updateAlertsConfig(patch: z.input<typeof alertsConfigInput>) {
  const next = { ...(await getAlertsConfig()), ...alertsConfigInput.parse(patch) };
  await write(CONFIG_KEY, next);
  return next;
}

export async function cronSecret() {
  return read<string>(CRON_SECRET_KEY);
}

/** Momentul ultimei verificari terminate (null = alertele n-au pornit niciodata). */
export async function lastAlertsRun() {
  return (await read<State>(STATE_KEY))?.runAt || null;
}

// ---------- views ----------

const num = (v: number) => v.toLocaleString("ro-RO");

function ago(from: number, now: number) {
  const h = Math.round((now - from) / HOUR);
  if (h < 1) return "de mai puțin de o oră";
  if (h < 48) return h === 1 ? "acum o oră" : `acum ${h}${h >= 20 ? " de" : ""} ore`;
  const d = Math.round(h / 24);
  return `acum ${d}${d >= 20 ? " de" : ""} zile`;
}

type PageScan = { pageId: string; name: string; reels: ReelViews[]; error?: string };

async function scanPages(cfg: AlertsConfig, state: State) {
  const rows = (
    await getDb()
      .select()
      .from(pages)
      .where(and(eq(pages.platform, "facebook"), eq(pages.active, true), eq(pages.tokenStatus, "ok"), isNotNull(pages.externalId), isNotNull(pages.accessTokenEnc)))
  ).filter((p) => !p.workspaceId || !cfg.mutedWorkspaceIds.includes(p.workspaceId));
  return Promise.all(
    rows.map(async (p) => {
      const scan: PageScan & { liveName: () => Promise<string> } = { pageId: p.id, name: p.name, reels: [], liveName: async () => p.name };
      try {
        const token = decrypt(p.accessTokenEnc!);
        // Prima data citim si istoricul, ca un clip vechi peste prag sa nu fie anuntat mai tarziu.
        scan.reels = await listReelViews(p.externalId!, token, state.pages.includes(p.id) ? 50 : 500);
        // Paginile redenumite pe Facebook pot avea inca numele vechi in AppMaxing.
        scan.liveName = async () => (await livePageName(p.externalId!, token)) ?? p.name;
      } catch (e) {
        scan.error = (e as Error).message;
      }
      return scan;
    }),
  );
}

// ---------- postari ----------

type PostProblem = { key: string; text: string };

async function postProblems(now: number): Promise<PostProblem[]> {
  const db = getDb();
  const cols = { id: postTargets.id, status: postTargets.status, at: postTargets.scheduledAt, startedAt: postTargets.startedAt, error: postTargets.error, title: posts.title, page: pages.name };
  const query = () => db.select(cols).from(postTargets).innerJoin(posts, eq(postTargets.postId, posts.id)).innerJoin(pages, eq(postTargets.pageId, pages.id));
  const failed = await query().where(and(eq(postTargets.status, "failed"), gte(postTargets.scheduledAt, now - 7 * DAY)));
  const out = failed.map((t) => ({
    // O reincercare care esueaza din nou are alt startedAt, deci se anunta iar.
    key: `failed:${t.id}:${t.startedAt ?? t.at}`,
    text: `❌ Postare eșuată pe ${t.page}\n„${t.title}”\nMotiv: ${(t.error ?? "necunoscut").slice(0, 200)}`,
  }));
  const worker = await workerStatus();
  if (!worker.lastSeen || now - worker.lastSeen > Math.max(WORKER_OFFLINE_MS, 5 * MIN)) {
    const late = await query().where(and(inArray(postTargets.status, ["scheduled", "publishing"]), lt(postTargets.scheduledAt, now - LATE_MS), gte(postTargets.scheduledAt, now - 7 * DAY)));
    for (const t of late) out.push({ key: `late:${t.id}:${t.at}`, text: `⏰ Postarea de pe ${t.page} n-a ieșit la ora ei\n„${t.title}”\nMotiv: worker-ul de pe Mac e oprit` });
  }
  return out;
}

// ---------- magazine ----------

type ShopCheck = CheckResult & { key: string; kind: "Magazin" | "Checkout"; name: string; host: string };

async function checkShops(cfg: AlertsConfig, state: State, withCheckout: boolean): Promise<ShopCheck[]> {
  const rows = await getDb().select({ id: workspaces.id, name: workspaces.name, link: workspaces.productLink }).from(workspaces);
  const seen = new Set<string>();
  const shops = rows.flatMap((w) => {
    if (!w.link || cfg.mutedWorkspaceIds.includes(w.id) || !URL.canParse(w.link)) return [];
    const u = new URL(w.link);
    const link = `${u.origin}${u.pathname}`;
    if (!/^https?:$/.test(u.protocol) || seen.has(link)) return [];
    seen.add(link);
    return [{ name: w.name, host: u.hostname, link }];
  });
  const lists = await Promise.all(
    shops.map(async ({ name, host, link }) => {
      const site: ShopCheck = { key: `site:${link}`, kind: "Magazin", name, host, ...(await checkStorefront(link)) };
      const key = `checkout:${link}`;
      const suspect = (state.shops[key]?.fails ?? 0) > 0;
      // Cu site-ul cazut, checkout-ul e cazut si el: un singur mesaj ajunge.
      if (site.status === "down" || !(withCheckout || suspect)) return [site];
      return [site, { key, kind: "Checkout" as const, name, host, ...(await checkCheckout(link)) }];
    }),
  );
  return lists.flat();
}

// ---------- rulare ----------

/** O singura rulare odata (cron-ul si o verificare ceruta prin MCP se pot suprapune). */
async function acquireLock(now: number) {
  const got = await getDb()
    .insert(settings)
    .values({ key: LOCK_KEY, value: true, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { updatedAt: now }, setWhere: lt(settings.updatedAt, now - 3 * MIN) })
    .returning({ key: settings.key });
  return got.length > 0;
}

export type AlertsResult = {
  skipped?: string;
  sent: string[];
  pages?: Array<{ name: string; reels: number; top: ReelViews | null; error?: string }>;
  shops?: Array<{ name: string; host: string; kind: string; status: string; reason?: string }>;
  errors: string[];
};

/** `dryRun`: verifica tot acum si arata ce ar trimite, fara mesaje si fara sa tina minte nimic. */
export async function runAlerts(opts: { now?: number; dryRun?: boolean } = {}): Promise<AlertsResult> {
  const now = opts.now ?? Date.now();
  const dry = !!opts.dryRun;
  const cfg = await getAlertsConfig();
  if (!cfg.enabled && !dry) return { skipped: "disabled", sent: [], errors: [] };
  if (!dry && !(await acquireLock(now))) return { skipped: "already running", sent: [], errors: [] };
  try {
    return await run(cfg, now, dry);
  } finally {
    if (!dry) await getDb().update(settings).set({ updatedAt: 0 }).where(eq(settings.key, LOCK_KEY));
  }
}

async function run(cfg: AlertsConfig, now: number, dry: boolean): Promise<AlertsResult> {
  const state: State = { ...emptyState(), ...((await read<Partial<State>>(STATE_KEY)) ?? {}) };
  const res: AlertsResult = { sent: [], errors: [] };
  /** Retinem evenimentul doar daca mesajul a plecat; altfel il reincercam la rularea urmatoare. */
  const notify = async (text: string) => {
    try {
      if (!dry) await sendTelegram(text);
      res.sent.push(text);
      return true;
    } catch (e) {
      res.errors.push((e as Error).message);
      return false;
    }
  };

  const viewsDue = dry || now - state.viewsAt >= VIEWS_EVERY_MS - SLACK_MS;
  const checkoutDue = dry || now - state.checkoutAt >= CHECKOUT_EVERY_MS - SLACK_MS;
  const [problems, shops, scans] = await Promise.all([postProblems(now), checkShops(cfg, state, checkoutDue), viewsDue ? scanPages(cfg, state) : []]);

  // Postari
  if (state.posts === null) {
    state.posts = problems.map((p) => p.key);
  } else {
    const known = new Set(state.posts);
    for (const p of problems) if (!known.has(p.key) && (await notify(p.text))) state.posts.push(p.key);
    state.posts = state.posts.slice(-1000);
  }

  // Magazine
  for (const s of shops) {
    const prev = state.shops[s.key] ?? { fails: 0, alerted: false };
    if (s.status === "unknown") continue;
    if (s.status === "down") {
      const next = { fails: prev.fails + 1, alerted: prev.alerted };
      if (!next.alerted && next.fails >= FAILS_TO_ALERT) next.alerted = await notify(`🚨 ${s.kind} căzut: ${s.name} (${s.host})\nMotiv: ${s.reason}`);
      state.shops[s.key] = next;
    } else {
      const unsent = prev.alerted && !(await notify(`✅ ${s.kind} pornit din nou: ${s.name} (${s.host})`));
      state.shops[s.key] = unsent ? prev : { fails: 0, alerted: false };
    }
  }

  // Views
  const clips = new Set(state.clips);
  for (const scan of scans) {
    if (scan.error) {
      res.errors.push(`${scan.name}: ${scan.error}`);
      continue;
    }
    const firstTime = !state.pages.includes(scan.pageId);
    for (const reel of scan.reels) {
      if (reel.views == null || reel.views < cfg.viewsThreshold || clips.has(reel.id)) continue;
      if (firstTime) {
        clips.add(reel.id);
        continue;
      }
      const title = reel.description?.split("\n")[0].trim().slice(0, 120);
      const lines = [
        `🚀 Clip care explodează pe ${await scan.liveName()}: ${num(reel.views)} views`,
        title ? `„${title}”` : null,
        reel.createdAt ? `Postat ${ago(reel.createdAt, now)}` : null,
        reel.url,
      ];
      if (await notify(lines.filter(Boolean).join("\n"))) clips.add(reel.id);
    }
    if (firstTime) state.pages.push(scan.pageId);
  }
  state.clips = [...clips].slice(-5000);

  if (viewsDue) {
    state.viewsAt = now;
    res.pages = scans.map((s) => ({
      name: s.name,
      reels: s.reels.length,
      top: s.reels.reduce<ReelViews | null>((a, b) => ((b.views ?? -1) > (a?.views ?? -1) ? b : a), null),
      ...(s.error ? { error: s.error } : {}),
    }));
  }
  if (checkoutDue) state.checkoutAt = now;
  state.runAt = now;
  res.shops = shops.map(({ name, host, kind, status, reason }) => ({ name, host, kind, status, ...(reason ? { reason } : {}) }));
  if (!dry) await write(STATE_KEY, state);
  return res;
}
