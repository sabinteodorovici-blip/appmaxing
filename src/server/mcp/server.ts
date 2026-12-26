import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { config, fileUrl, fromStorageRel } from "../config";
import { copyLocalToTemp, downloadToTemp } from "../download";
import { activeJobs, latestJobFor } from "../jobs/queue";
import * as products from "../services/products";
import * as videosSvc from "../services/videos";
import * as transcripts from "../services/transcripts";
import * as edits from "../services/edits";
import * as renders from "../services/renders";
import * as pagesSvc from "../services/pages";
import * as templates from "../services/templates";
import * as assets from "../services/assets";
import * as posts from "../services/posts";
import * as content from "../services/content";
import * as workspacesSvc from "../services/workspaces";
import * as clientsSvc from "../services/clients";
import { buildDailyReport } from "../services/daily-report";
import { alertsConfigInput, getAlertsConfig, lastAlertsRun, runAlerts, updateAlertsConfig } from "../services/alerts";
import { getOutlierConfig, runOutlierBoost, updateOutlierConfig } from "../services/outliers";
import { resyncMeta } from "../meta/resync";
import * as ai from "../services/ai-influencer";
import { runAs } from "../scope";
import { PRODUCT_STATUSES } from "../services/products";
import type { HookItem } from "@/lib/template-schema";

export type McpOptions = {
  /** Permite import_video cu o cale locala (doar prin stdio, pe calculatorul tau). */
  allowLocalPaths: boolean;
  /** URL-ul public al aplicatiei, pentru linkuri catre fisiere (ex. https://app.domeniu.ro). */
  publicUrl?: string;
};

const INSTRUCTIONS = `AppMaxing: biblioteca video pe produse ecom + editor (hooks, subtitrari, logo, crop 9:16) + variante unice per Pagina + programare postari.
Flux tipic: 1) find_or_create_product, 2) import_video (link direct de download, ex. din Higgsfield) legat de produs, 3) wait_for pana videoul e "ready", 4) create_edit cu hook-uri (in engleza, scurte, primul rand al videoului), 5) preview_variants, 6) render pentru Pagini sau schedule_post (care pune singur randarile in coada).
Toate videourile si textele sunt in engleza. Timpii sunt in milisecunde; datele calendaristice sunt ISO 8601 sau ms epoch UTC.
Worker-ul (pnpm worker) trebuie sa ruleze ca importurile, transcrierile si randarile sa avanseze.`;

function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(e: unknown) {
  return { isError: true, content: [{ type: "text" as const, text: `Eroare: ${(e as Error)?.message ?? String(e)}` }] };
}

function toMs(v: string | number | undefined | null) {
  if (v == null || v === "") return undefined;
  if (typeof v === "number") return v;
  const n = Number(v);
  if (Number.isFinite(n)) return n;
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new Error(`Data invalida: ${v}`);
  return t;
}

const iso = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString() : null);

export function createAppMaxingMcp(opts: McpOptions) {
  const server = new McpServer({ name: "appmaxing", version: "0.2.0" }, { instructions: INSTRUCTIONS });
  const abs = (rel: string | null | undefined) => {
    const u = fileUrl(rel);
    return u && opts.publicUrl ? `${opts.publicUrl.replace(/\/$/, "")}${u}` : u;
  };

  // Ajutor: inregistreaza un tool si transforma erorile in raspunsuri lizibile pentru Claude.
  function tool<S extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    fn: (args: z.infer<z.ZodObject<S>>) => unknown | Promise<unknown>,
    annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean } = {},
  ) {
    server.registerTool(name, { description, inputSchema: shape, annotations }, (async (args: z.infer<z.ZodObject<S>>) => {
      try {
        return json(await fn(args));
      } catch (e) {
        return fail(e);
      }
    }) as never);
  }

  const videoView = (v: NonNullable<Awaited<ReturnType<typeof videosSvc.getVideo>>>) => ({
    id: v.id,
    title: v.title,
    status: v.status,
    error: v.error,
    productId: v.productId,
    source: v.source,
    tags: v.tags,
    width: v.width,
    height: v.height,
    durationMs: v.durationMs,
    hasAudio: v.hasAudio,
    thumbUrl: abs(v.thumbPath),
    createdAt: iso(v.createdAt),
  });

  const renderView = (r: NonNullable<Awaited<ReturnType<typeof renders.getRender>>>) => ({
    id: r.id,
    editId: r.editId,
    pageId: r.pageId,
    batchId: r.batchId,
    status: r.status,
    progress: r.progress,
    error: r.error,
    durationMs: r.durationMs,
    sizeBytes: r.sizeBytes,
    hookTexts: r.variantParams.hookTexts,
    fileUrl: abs(r.outputPath),
    filePath: r.outputPath ? fromStorageRel(r.outputPath) : null,
    thumbUrl: abs(r.thumbPath),
    finishedAt: iso(r.finishedAt),
  });

  async function resolveProductId(a: { productId?: string | null; productName?: string | null; createProductIfMissing?: boolean }) {
    if (a.productId) {
      if (!(await products.getProduct(a.productId))) throw new Error(`Produs inexistent: ${a.productId}`);
      return a.productId;
    }
    if (a.productName) {
      const p = await products.findProductByName(a.productName);
      if (p) return p.id;
      if (a.createProductIfMissing ?? true) return (await products.createProduct({ name: a.productName })).id;
      throw new Error(`Nu exista produsul "${a.productName}"`);
    }
    return null;
  }

  const hookInput = z.object({
    text: z
      .string()
      .min(1)
      .max(200)
      .describe('Textul hook-ului, in engleza, scurt, scris normal (nu tot cu majuscule). "||" imparte in texte separate: "Babe, stop buying weird stuff for the dog 🙄 || Me: 😂" = hook sus + "Me: 😂" separat, mai jos, la stanga'),
    variants: z.array(z.string().max(200)).max(20).optional().describe("Formulari alternative; fiecare Pagina primeste alta"),
    startMs: z.number().int().min(0).optional(),
    endMs: z.number().int().min(0).nullable().optional().describe("null = pana la final (implicit)"),
    y: z.number().min(0).max(1).nullable().optional().describe("Pozitia verticala proprie (0 = sus, 1 = jos); ex. 0.77 pentru CTA-ul de jos. Implicit pozitia hook-ului din stil"),
    align: z.enum(["center", "left"]).optional().describe("center (implicit) sau left"),
    chance: z.number().min(0).max(1).optional().describe("Randomizer: sansa (0-1) ca textul sa apara pe un video/Pagina, ex. 0.5; lipsa = mereu"),
  });
  const toHooks = (hs: Array<z.infer<typeof hookInput>>): HookItem[] =>
    hs.map((h, i) => ({
      id: `h${i + 1}`,
      text: h.text,
      variants: h.variants ?? [],
      startMs: h.startMs ?? 0,
      endMs: h.endMs === undefined ? null : h.endMs,
      y: h.y ?? null,
      align: h.align ?? "center",
      ...(h.chance != null && h.chance < 1 ? { chance: h.chance } : {}),
    }));

  const styleInput = {
    templateId: z.string().nullable().optional().describe("Template de stil (vezi list_templates); null = cel implicit"),
    captions: z.boolean().optional().describe("Subtitrari automate pornite/oprite"),
    captionHighlight: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe("Culoarea cuvantului activ, ex. #B8FF3C"),
    logoAssetId: z.string().nullable().optional().describe("Logo (vezi list_logos); null = fara logo"),
    cropMode: z.enum(["center", "blurpad"]).optional().describe("center = taie la 9:16, blurpad = video intreg pe fundal blurat"),
    trimStartMs: z.number().int().min(0).optional(),
    trimEndMs: z.number().int().min(0).nullable().optional(),
    name: z.string().max(200).optional(),
  };

  async function applyStyle(editId: string, a: z.infer<z.ZodObject<typeof styleInput>> & { hooks?: Array<z.infer<typeof hookInput>> }) {
    const e = await edits.getEdit(editId);
    if (!e) throw new Error("Edit inexistent");
    const o = structuredClone(e.overrides ?? {});
    if (a.captions !== undefined) o.captions = { ...o.captions, enabled: a.captions };
    if (a.captionHighlight) o.captions = { ...o.captions, highlightColor: a.captionHighlight };
    if (a.logoAssetId !== undefined) o.logo = a.logoAssetId ? { ...o.logo, enabled: true, assetId: a.logoAssetId } : { ...o.logo, enabled: false };
    if (a.cropMode) o.crop = { ...o.crop, mode: a.cropMode };
    return edits.updateEdit(editId, {
      overrides: o,
      ...(a.templateId !== undefined ? { templateId: a.templateId } : {}),
      ...(a.hooks ? { hooks: toHooks(a.hooks) } : {}),
      ...(a.trimStartMs !== undefined ? { trimStartMs: a.trimStartMs } : {}),
      ...(a.trimEndMs !== undefined ? { trimEndMs: a.trimEndMs } : {}),
      ...(a.name ? { name: a.name } : {}),
    });
  }

  const editView = async (id: string) => {
    const e = await edits.getEdit(id);
    if (!e) throw new Error("Edit inexistent");
    const spec = await edits.resolveEditSpec(e);
    return {
      id: e.id,
      videoId: e.videoId,
      name: e.name,
      templateId: e.templateId,
      hooks: e.hooks,
      trimStartMs: e.trimStartMs,
      trimEndMs: e.trimEndMs,
      style: {
        captions: spec.captions.enabled,
        captionFont: spec.captions.font,
        captionHighlight: spec.captions.highlightColor,
        hookFont: spec.hook.font,
        logo: spec.logo.enabled ? spec.logo.assetId : null,
        crop: spec.crop.mode,
      },
      editorUrl: `${(opts.publicUrl ?? "").replace(/\/$/, "")}/editor/${e.id}`,
    };
  };

  // ---------------- Produse ----------------

  tool(
    "list_products",
    "Lista produselor ecom cu numarul de videouri, edituri si randari. Implicit fara cele arhivate.",
    {
      q: z.string().optional().describe("Cauta in nume, SKU, categorie, taguri"),
      category: z.string().optional(),
      status: z.enum(["all", ...PRODUCT_STATUSES]).optional(),
      tag: z.string().optional(),
    },
    async (a) =>
      (await products.listProducts(a)).map((p) => ({
        id: p.id, name: p.name, category: p.category, status: p.status, price: p.price, currency: p.currency, tags: p.tags,
        angles: p.angles, videoCount: p.videoCount, readyCount: p.readyCount, editCount: p.editCount, renderCount: p.renderCount,
      })),
    { readOnlyHint: true },
  );

  tool(
    "get_product",
    "Detaliile unui produs, cu unghiurile de vanzare si toate videourile lui.",
    { productId: z.string() },
    async ({ productId }) => (await products.productSummary(productId)) ?? Promise.reject(new Error("Produs inexistent")),
    { readOnlyHint: true },
  );

  const productFields = {
    category: z.string().max(80).nullable().optional(),
    price: z.number().min(0).nullable().optional(),
    currency: z.string().length(3).optional(),
    status: z.enum(PRODUCT_STATUSES).optional(),
    sku: z.string().max(100).nullable().optional(),
    url: z.string().max(500).nullable().optional().describe("Link catre produs in magazin"),
    image: z.string().max(500).nullable().optional().describe("Link imagine produs"),
    description: z.string().max(4000).nullable().optional(),
    notes: z.string().max(2000).nullable().optional(),
    tags: z.array(z.string()).max(30).optional(),
    angles: z.array(z.string().max(200)).max(50).optional().describe("Unghiuri de vanzare / hook-uri in engleza; devin hook-urile implicite"),
  };

  tool(
    "find_or_create_product",
    "Gaseste produsul dupa nume (fara diferenta de majuscule) sau il creeaza. Daca exista, campurile date il actualizeaza.",
    { name: z.string().min(1).max(200), ...productFields },
    async ({ name, ...rest }) => {
      const existing = await products.findProductByName(name);
      const clean = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
      if (existing) return { created: false, product: Object.keys(clean).length ? await products.updateProduct(existing.id, clean) : existing };
      return { created: true, product: await products.createProduct({ name, ...clean }) };
    },
  );

  tool(
    "update_product",
    "Modifica un produs (nume, categorie, pret, status, unghiuri de vanzare etc.).",
    { productId: z.string(), name: z.string().min(1).max(200).optional(), ...productFields },
    async ({ productId, ...rest }) => {
      if (!(await products.getProduct(productId))) throw new Error("Produs inexistent");
      return products.updateProduct(productId, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)));
    },
    { idempotentHint: true },
  );

  // ---------------- Videouri ----------------

  tool(
    "list_videos",
    "Cauta videouri in biblioteca.",
    {
      q: z.string().optional(),
      productId: z.string().optional().describe('ID produs sau "none" pentru videouri fara produs'),
      source: z.string().optional().describe("upload | higgsfield | ugc | other"),
      status: z.enum(["all", "untranscribed", "transcribed", "edited", "rendered"]).optional(),
      tag: z.string().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
    async ({ limit, ...f }) =>
      (await videosSvc.listVideos(f)).slice(0, limit ?? 50).map((v) => ({ ...videoView(v), hasTranscript: v.hasTranscript, editCount: v.editCount, renderCount: v.renderCount })),
    { readOnlyHint: true },
  );

  tool(
    "get_video",
    "Un video cu transcriptul (text) si editurile lui.",
    { videoId: z.string() },
    async ({ videoId }) => {
      const v = await videosSvc.getVideo(videoId);
      if (!v) throw new Error("Video inexistent");
      const words = await transcripts.effectiveWords(videoId);
      return {
        ...videoView(v),
        transcript: words.length ? words.map((w) => w.text).join(" ") : null,
        edits: (await edits.editsForVideo(videoId)).map((e) => ({ id: e.id, name: e.name, hooks: e.hooks.map((h) => h.text) })),
      };
    },
    { readOnlyHint: true },
  );

  tool(
    "import_video",
    `Importa un video in biblioteca dintr-un link direct de download (ex. Higgsfield)${opts.allowLocalPaths ? " sau dintr-o cale locala" : ""}. Duplicatele (acelasi fisier) sunt recunoscute. Dupa import urmeaza procesarea (proxy, thumbnail, transcriere): foloseste wait_for.`,
    {
      url: z.string().url().optional(),
      ...(opts.allowLocalPaths ? { path: z.string().optional().describe("Cale absoluta pe calculatorul local") } : {}),
      productId: z.string().optional(),
      productName: z.string().optional().describe("Alternativ la productId; produsul se creeaza daca nu exista"),
      title: z.string().max(200).optional(),
      tags: z.array(z.string()).max(30).optional(),
      source: z.string().max(40).optional().describe('Implicit "higgsfield" daca linkul e de la Higgsfield, altfel "other"'),
    },
    async (a) => {
      const p = (a as { path?: string }).path;
      if (!a.url && !p) throw new Error("Da un url sau o cale");
      const productId = await resolveProductId(a);
      const got = a.url ? await downloadToTemp(a.url) : await copyLocalToTemp(p!);
      const source = a.source ?? (a.url && /higgsfield/i.test(a.url) ? "higgsfield" : a.url ? "other" : "upload");
      const r = await videosSvc.importVideoFile({ tmpPath: got.tmpPath, filename: got.filename, productId, source, title: a.title, tags: a.tags?.map(products.normTag) });
      if (r.duplicate && productId && !r.video.productId) await products.assignVideosToProduct([r.video.id], productId);
      return { duplicate: r.duplicate, video: videoView((await videosSvc.getVideo(r.video.id))!) };
    },
  );

  tool(
    "update_videos",
    "Modifica unul sau mai multe videouri: le leaga de un produs, adauga/scoate taguri sau schimba titlul (doar pentru un singur video).",
    {
      videoIds: z.array(z.string()).min(1).max(500),
      productId: z.string().nullable().optional().describe("null = scoate produsul"),
      productName: z.string().optional(),
      addTags: z.array(z.string()).optional(),
      removeTags: z.array(z.string()).optional(),
      title: z.string().max(200).optional(),
    },
    async (a) => {
      let moved = 0;
      if (a.productId !== undefined || a.productName) {
        const pid = a.productId === null ? null : await resolveProductId(a);
        moved = await products.assignVideosToProduct(a.videoIds, pid);
      }
      const tagged = a.addTags || a.removeTags ? await products.tagVideos(a.videoIds, a.addTags, a.removeTags) : 0;
      if (a.title) {
        if (a.videoIds.length !== 1) throw new Error("Titlul se poate schimba doar pentru un video");
        await videosSvc.updateVideo(a.videoIds[0], { title: a.title });
      }
      return { moved, tagged };
    },
    { idempotentHint: true },
  );

  // ---------------- Transcriere ----------------

  tool(
    "get_transcript",
    "Transcriptul unui video: textul si cuvintele cu timpi (ms).",
    { videoId: z.string(), withTimings: z.boolean().optional() },
    async ({ videoId, withTimings }) => {
      const t = await transcripts.getTranscript(videoId);
      if (!t) return { status: "missing", hint: "Foloseste transcribe_video sau asteapta ingest-ul" };
      const words = t.editedWords ?? t.words;
      return {
        model: t.model,
        edited: !!t.editedWords,
        text: words.map((w) => w.text).join(" "),
        words: withTimings ? words.map((w) => ({ text: w.text, start: Math.round(w.start), end: Math.round(w.end) })) : undefined,
      };
    },
    { readOnlyHint: true },
  );

  tool(
    "transcribe_video",
    "Porneste (din nou) transcrierea Whisper pentru un video. Corecturile anterioare se pierd.",
    { videoId: z.string() },
    async ({ videoId }) => {
      if (!(await videosSvc.getVideo(videoId))) throw new Error("Video inexistent");
      return { jobId: await transcripts.requestTranscription(videoId) };
    },
  );

  tool(
    "correct_transcript",
    "Corecteaza cuvinte gresite in subtitrari (ex. numele produsului). Inlocuieste fiecare cuvant egal cu 'from' (fara diferenta de majuscule si punctuatie) cu 'to'.",
    { videoId: z.string(), replacements: z.array(z.object({ from: z.string().min(1), to: z.string().min(1) })).min(1).max(50) },
    async ({ videoId, replacements }) => {
      const words = await transcripts.effectiveWords(videoId);
      if (!words.length) throw new Error("Videoul nu are transcript");
      const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
      const map = new Map(replacements.map((r) => [norm(r.from), r.to]));
      let changed = 0;
      const next = words.map((w) => {
        const to = map.get(norm(w.text));
        if (!to) return w;
        changed++;
        const trail = /[.,!?;:]+$/.exec(w.text)?.[0] ?? "";
        return { ...w, text: to + (to.endsWith(trail) ? "" : trail) };
      });
      await transcripts.saveEditedWords(videoId, next);
      return { changed };
    },
  );

  // ---------------- Stiluri, Pagini, logo-uri ----------------

  tool(
    "list_templates",
    "Template-urile de stil (fonturi, culori, pozitii hook/subtitrari).",
    {},
    async () => (await templates.listTemplates()).map((t) => ({ id: t.id, name: t.name, isDefault: t.isDefault, hookFont: t.spec.hook.font, captionFont: t.spec.captions.font, highlight: t.spec.captions.highlightColor, crop: t.spec.crop.mode })),
    { readOnlyHint: true },
  );

  tool(
    "daily_report",
    "Raportul zilnic al Paginilor FB/IG pe ultimele 24h (00:00-00:00 ora Romaniei): views, reach, urmaritori (+/-), postari iesite/esuate, Login expired, worker Mac online. " +
      "Cifrele vin live din Meta. Eligibilitatea la recomandari nu e in API: trimite-o in `eligibility` dupa ce o citesti in Chrome " +
      "(ca Pagina: facebook.com/professional_dashboard/status/ > Page recommendation); fara ea se arata ultima stare stiuta. `text` e gata de trimis pe Telegram.",
    {
      eligibility: z
        .array(z.object({ page: z.string().describe("id AppMaxing, id Facebook sau numele Paginii"), recommendation: z.string(), monetization: z.string().optional() }))
        .optional(),
      endAt: z.union([z.string(), z.number()]).optional().describe("Sfarsitul ferestrei; implicit ultimul miez al noptii ora Romaniei"),
      saveSnapshot: z.boolean().optional().describe("false = nu muta reperul pentru urmaritori (pentru teste)"),
    },
    async (a) => buildDailyReport({ eligibility: a.eligibility, endAt: toMs(a.endAt), saveSnapshot: a.saveSnapshot }),
    { readOnlyHint: false },
  );

  tool(
    "alerts",
    "Alertele automate de pe Telegram: reel peste pragul de views (si postat manual), postare esuata, magazin sau checkout cazut. Ruleaza singure la 10 minute, si cu Mac-ul oprit. " +
      "check=true verifica tot acum si arata views, magazine si ce s-ar trimite, fara sa trimita. `config` schimba pragul, workspace-urile ignorate sau le opreste.",
    { check: z.boolean().optional(), config: alertsConfigInput.optional() },
    async (a) => ({
      config: a.config ? await updateAlertsConfig(a.config) : await getAlertsConfig(),
      lastRun: iso(await lastAlertsRun()),
      ...(a.check ? { check: await runAs(null, () => runAlerts({ dryRun: true })) } : {}),
    }),
    { readOnlyHint: false },
  );

  tool(
    "outlier_boost",
    "Split test automat: gaseste postarile publicate care au facut mult peste mediana Paginii lor (outlier) si programeaza pe ACEEASI Pagina " +
      "cateva variatii ale clipului (titlu [Split]) plus o repostare dupa cateva zile (titlu [Repost]). Worker-ul il ruleaza singur la 30 min. " +
      "dryRun=true doar arata ce ar face. `config` schimba pragurile (minViews, multiplier, variations, repostAfterDays, enabled...).",
    {
      dryRun: z.boolean().optional(),
      config: z
        .object({
          enabled: z.boolean(),
          minViews: z.number().int().min(0),
          multiplier: z.number().min(1),
          baselinePosts: z.number().int().min(3).max(100),
          minAgeHours: z.number().min(0),
          maxAgeHours: z.number().min(1),
          variations: z.number().int().min(0).max(10),
          repostAfterDays: z.number().min(0).max(30),
        })
        .partial()
        .optional(),
    },
    async (a) => {
      const config = a.config ? await updateOutlierConfig(a.config) : await getOutlierConfig();
      if (a.config && !a.dryRun) return { config };
      return { config, outliers: await runOutlierBoost({ dryRun: a.dryRun ?? true }) };
    },
    { readOnlyHint: false },
  );

  tool(
    "list_pages",
    "Paginile (conturile) pe care se posteaza; fiecare primeste o varianta unica a videoului.",
    { onlyActive: z.boolean().optional() },
    async ({ onlyActive }) =>
      (await pagesSvc.listPages(onlyActive ?? false)).map((p) => ({ id: p.id, name: p.name, platform: p.platform, handle: p.handle, active: p.active, defaultTemplateId: p.defaultTemplateId, hookPool: p.hookPool, ...(p.aiInfluencer ? { aiInfluencer: true } : {}) })),
    { readOnlyHint: true },
  );

  tool(
    "resync_pages",
    "Butonul Resync: verifica acum in Meta numele, poza, urmaritorii si views-urile Paginilor (Facebook si Instagram, si clipurile postate manual), corecteaza ce e diferit si arata schimbarile si Paginile care n-au putut fi citite.",
    { pageId: z.string().optional() },
    async ({ pageId }) => resyncMeta({ pageId }),
    { readOnlyHint: false },
  );

  tool(
    "list_logos",
    "Logo-urile incarcate (pentru watermark).",
    {},
    async () => (await assets.listAssets("logo")).map((a) => ({ id: a.id, name: a.name, width: a.width, height: a.height })),
    { readOnlyHint: true },
  );

  // ---------------- Edituri ----------------

  tool(
    "create_edit",
    "Creeaza un edit (hook-uri + stil) pentru un video. Fara hooks, se folosesc unghiurile de vanzare ale produsului.",
    { videoId: z.string(), hooks: z.array(hookInput).max(10).optional(), ...styleInput },
    async (a) => {
      const e = await edits.createEdit(a.videoId, a.templateId ?? null);
      await applyStyle(e.id, a);
      return editView(e.id);
    },
  );

  tool(
    "update_edit",
    "Modifica hook-urile sau stilul unui edit existent. hooks inlocuieste lista intreaga.",
    { editId: z.string(), hooks: z.array(hookInput).max(10).optional(), ...styleInput },
    async ({ editId, ...a }) => {
      await applyStyle(editId, a);
      return editView(editId);
    },
    { idempotentHint: true },
  );

  tool("get_edit", "Un edit cu hook-urile si stilul rezultat.", { editId: z.string() }, ({ editId }) => editView(editId), { readOnlyHint: true });

  tool(
    "preview_variants",
    "Arata ce varianta primeste fiecare Pagina (hook ales, zoom, viteza, culoare) fara sa randeze.",
    { editId: z.string(), pageIds: z.array(z.string()).optional().describe("Implicit toate Paginile active") },
    async ({ editId, pageIds }) => {
      const e = await edits.getEdit(editId);
      if (!e) throw new Error("Edit inexistent");
      const list = pageIds
        ? (await Promise.all(pageIds.map((id) => pagesSvc.getPage(id)))).filter((p): p is NonNullable<typeof p> => !!p)
        : await pagesSvc.listPages(true);
      const out = [];
      for (const p of list) {
        const v = await renders.variantFor(e, p);
        out.push( { pageId: p.id, pageName: p.name, hooks: v.hookTexts, zoom: +v.zoom.toFixed(3), speed: +v.speed.toFixed(3), mirror: v.mirror, captionHighlight: v.captionHighlight });
      }
      return out;
    },
    { readOnlyHint: true },
  );

  // ---------------- Randari ----------------

  tool(
    "render",
    'Pune in coada randari pentru un edit: "master" = un fisier fara variatie, "all" = cate o varianta pentru fiecare Pagina activa, sau o lista de ID-uri de Pagini.',
    { editId: z.string(), target: z.union([z.literal("master"), z.literal("all"), z.array(z.string()).min(1)]) },
    ({ editId, target }) => renders.enqueueRenders(editId, target === "master" ? null : target),
  );

  tool(
    "list_renders",
    "Randarile recente (optional pentru un edit), cu link catre fisierul MP4.",
    { editId: z.string().optional(), limit: z.number().int().min(1).max(200).optional() },
    async ({ editId, limit }) => (await renders.listRenders({ editId, limit: limit ?? 30 })).map((r) => ({ ...renderView(r.render), pageName: r.pageName, editName: r.editName })),
    { readOnlyHint: true },
  );

  tool(
    "retry_render",
    "Reincearca o randare esuata sau anulata.",
    { renderId: z.string() },
    async ({ renderId }) => {
      await renders.retryRender(renderId);
      return renderView((await renders.getRender(renderId))!);
    },
  );

  // ---------------- Asteptare / stare ----------------

  tool(
    "job_status",
    "Joburile in curs (import, transcriere, randare). Daca stau mult 'queued', worker-ul nu ruleaza.",
    {},
    async () => {
      const jobs = await activeJobs();
      return {
        queued: jobs.filter((j) => j.status === "queued").length,
        running: jobs.filter((j) => j.status === "running").map((j) => ({ type: j.type, refId: j.refId, progress: +j.progress.toFixed(2) })),
        workerConcurrency: config.workerConcurrency,
      };
    },
    { readOnlyHint: true },
  );

  tool(
    "wait_for",
    "Asteapta (maxim timeoutSec) pana videourile sunt importate (si optional transcrise) si/sau randarile sunt gata. Intoarce starea curenta chiar daca nu s-a terminat.",
    {
      videoIds: z.array(z.string()).optional(),
      renderIds: z.array(z.string()).optional(),
      batchId: z.string().optional(),
      requireTranscript: z.boolean().optional().describe("Asteapta si transcrierea (implicit false)"),
      timeoutSec: z.number().int().min(1).max(300).optional().describe("Implicit 90"),
    },
    async (a) => {
      const deadline = Date.now() + (a.timeoutSec ?? 90) * 1000;
      const renderIds = async () => {
        const ids = new Set(a.renderIds ?? []);
        if (a.batchId) (await renders.listRenders({ limit: 500 })).filter((r) => r.render.batchId === a.batchId).forEach((r) => ids.add(r.render.id));
        return [...ids];
      };
      const snapshot = async () => {
        const vids = [];
        for (const id of a.videoIds ?? []) {
          const v = await videosSvc.getVideo(id);
          const hasT = !!(await transcripts.getTranscript(id));
          const done = !v || v.status === "error" || (v.status === "ready" && (!a.requireTranscript || hasT));
          vids.push({ id, status: v?.status ?? "missing", error: v?.error ?? null, hasTranscript: hasT, done });
        }
        const rs = [];
        for (const id of await renderIds()) {
          const r = await renders.getRender(id);
          rs.push({ ...(r ? renderView(r) : { id, status: "missing" }), done: !r || ["done", "error", "canceled"].includes(r.status) });
        }
        return { videos: vids, renders: rs, allDone: [...vids, ...rs].every((x) => x.done) };
      };
      let s = await snapshot();
      while (!s.allDone && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        s = await snapshot();
      }
      return { ...s, timedOut: !s.allDone };
    },
    { readOnlyHint: true },
  );

  // ---------------- Programare postari ----------------

  const scheduleInput = z
    .union([
      z.object({ mode: z.literal("auto"), startAt: z.union([z.string(), z.number()]).optional().describe("De cand incepe esalonarea") }),
      z.object({ mode: z.literal("manual"), times: z.record(z.string(), z.union([z.string(), z.number()])).describe("pageId -> data/ora") }),
      z.object({ mode: z.literal("draft") }),
    ])
    .describe("auto = esalonare anti-spam pe sloturile Paginilor; manual = ora exacta per Pagina; draft = doar salveaza");

  const postInput = {
    editId: z.string().optional(),
    videoId: z.string().optional().describe("Alternativ: se creeaza un edit cu template-ul implicit"),
    renderId: z.string().optional().describe("Alternativ: posteaza exact acest fisier randat"),
    pageIds: z.union([z.literal("all"), z.array(z.string()).min(1)]),
    caption: z.string().min(1).max(2200).describe("In engleza. Accepta spintax {a|b|c} si {{page}}; fiecare Pagina primeste caption unic"),
    hashtags: z.array(z.string()).max(30).optional(),
    firstComment: z.string().max(2000).nullable().optional(),
    title: z.string().max(200).optional(),
    seed: z.string().max(64).optional().describe("Acelasi seed (si acelasi startAt) in preview_post si schedule_post = aceleasi ore si caption-uri"),
  };

  const toPostInput = (a: z.infer<z.ZodObject<typeof postInput>> & { schedule: z.infer<typeof scheduleInput> }): posts.PostInput => {
    const s = a.schedule;
    const schedule: posts.ScheduleInput =
      s.mode === "auto"
        ? { mode: "auto", startAt: toMs(s.startAt) }
        : s.mode === "manual"
          ? { mode: "manual", times: Object.fromEntries(Object.entries(s.times).map(([k, v]) => [k, toMs(v)!])) }
          : { mode: "draft" };
    return { ...a, schedule };
  };

  const postView = (d: posts.PostDetail) => ({
    id: d.post.id,
    status: d.post.status,
    title: d.post.title,
    caption: d.post.caption,
    hashtags: d.post.hashtags,
    editId: d.post.editId,
    targets: d.targets.map((t) => ({
      targetId: t.target.id,
      pageId: t.target.pageId,
      pageName: t.pageName,
      platform: t.platform,
      status: t.target.status,
      scheduledAt: t.target.scheduledAt,
      scheduledAtIso: iso(t.target.scheduledAt),
      caption: t.target.caption,
      renderId: t.target.renderId,
      renderStatus: t.renderStatus,
      renderUrl: abs(t.renderOutput),
      externalUrl: t.target.externalUrl,
      error: t.target.error,
    })),
  });

  tool(
    "suggest_slots",
    "Propune urmatoarele ore de postare per Pagina, respectand limitele anti-spam.",
    { pageIds: z.union([z.literal("all"), z.array(z.string()).min(1)]), startAt: z.union([z.string(), z.number()]).optional() },
    async ({ pageIds, startAt }) => (await posts.suggestSlots(pageIds, { startAt: toMs(startAt) })).map((s) => ({ ...s, atIso: iso(s.at) })),
    { readOnlyHint: true },
  );

  tool(
    "preview_post",
    "Simuleaza o programare: ce caption si ce ora primeste fiecare Pagina. Nu salveaza nimic.",
    { ...postInput, schedule: scheduleInput },
    async (a) => {
      const r = await posts.previewPost(toPostInput(a));
      return { slots: r.slots.map((s) => ({ ...s, atIso: iso(s.at) })) };
    },
    { readOnlyHint: true },
  );

  tool(
    "schedule_post",
    "Programeaza un video pe Pagini. Randarile lipsa per Pagina se pun automat in coada. Foloseste intai preview_post daca nu esti sigur.",
    { ...postInput, schedule: scheduleInput },
    async (a) => postView(await posts.createPost(toPostInput(a))),
  );

  tool(
    "list_posts",
    "Postarile programate / publicate.",
    {
      status: z.string().optional(),
      pageId: z.string().optional(),
      from: z.union([z.string(), z.number()]).optional(),
      to: z.union([z.string(), z.number()]).optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
    async (a) => (await posts.listPosts({ ...a, from: toMs(a.from), to: toMs(a.to) })).map(postView),
    { readOnlyHint: true },
  );

  tool("get_post", "O postare cu starea pe fiecare Pagina.", { postId: z.string() }, async ({ postId }) => {
      const d = await posts.getPost(postId);
      if (!d) throw new Error("Postare inexistenta");
      return postView(d);
    }, { readOnlyHint: true });

  tool(
    "cancel_post",
    "Anuleaza o postare (pe toate Paginile care inca nu au publicat).",
    { postId: z.string() },
    async ({ postId }) => {
      await posts.cancelPost(postId);
      return { ok: true };
    },
    { destructiveHint: true },
  );

  tool(
    "reschedule_target",
    "Muta publicarea pe o singura Pagina la alta ora.",
    { targetId: z.string(), at: z.union([z.string(), z.number()]) },
    async ({ targetId, at }) => {
      await posts.rescheduleTarget(targetId, toMs(at)!);
      return { ok: true, atIso: iso(toMs(at)) };
    },
  );

  // ---------------- Flux complet ----------------

  tool(
    "produce_video",
    "Flux complet intr-un pas: importa videoul (link sau ID existent), il leaga de produs, asteapta procesarea, creeaza editul cu hook-urile si fie pune randarile in coada pentru Pagini, fie programeaza postarea (daca dai caption + schedule).",
    {
      url: z.string().url().optional(),
      ...(opts.allowLocalPaths ? { path: z.string().optional() } : {}),
      videoId: z.string().optional().describe("Foloseste un video deja importat"),
      productId: z.string().optional(),
      productName: z.string().optional(),
      title: z.string().optional(),
      tags: z.array(z.string()).optional(),
      hooks: z.array(hookInput).max(10).optional(),
      ...styleInput,
      pageIds: z.union([z.literal("all"), z.literal("master"), z.array(z.string()).min(1)]).optional().describe('Implicit "all"'),
      caption: z.string().max(2200).optional().describe("Daca e dat impreuna cu schedule, se programeaza postarea"),
      hashtags: z.array(z.string()).max(30).optional(),
      schedule: scheduleInput.optional(),
      waitSec: z.number().int().min(5).max(280).optional().describe("Cat asteapta importul (implicit 180)"),
    },
    async (a) => {
      let videoId = a.videoId;
      let duplicate = false;
      const productId = await resolveProductId(a);
      if (!videoId) {
        const p = (a as { path?: string }).path;
        if (!a.url && !p) throw new Error("Da url, path sau videoId");
        const got = a.url ? await downloadToTemp(a.url) : await copyLocalToTemp(p!);
        const source = a.url && /higgsfield/i.test(a.url) ? "higgsfield" : a.url ? "other" : "upload";
        const r = await videosSvc.importVideoFile({ tmpPath: got.tmpPath, filename: got.filename, productId, source, title: a.title, tags: a.tags?.map(products.normTag) });
        videoId = r.video.id;
        duplicate = r.duplicate;
      }
      if (productId) await products.assignVideosToProduct([videoId], productId);
      const deadline = Date.now() + (a.waitSec ?? 180) * 1000;
      // Asteapta importul si, daca subtitrarile sunt pornite, transcrierea (randarea citeste transcriptul cand ruleaza).
      const pending = async (x: Awaited<ReturnType<typeof videosSvc.getVideo>>) => {
        if (!x) return false;
        if (x.status === "importing") return true;
        if (!(x.status === "ready" && x.hasAudio && a.captions !== false)) return false;
        if (await transcripts.getTranscript(videoId!)) return false;
        // Transcrierea e in coada sau inca n-a fost pusa in coada de ingest.
        const j = await latestJobFor(videoId!, "transcribe");
        return !j || j.status === "queued" || j.status === "running";
      };
      let v = await videosSvc.getVideo(videoId);
      while ((await pending(v)) && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        v = await videosSvc.getVideo(videoId);
      }
      if (!v) throw new Error("Video inexistent");
      if (v.status === "error") throw new Error(`Importul a esuat: ${v.error}`);
      const e = await edits.createEdit(videoId, a.templateId ?? null);
      await applyStyle(e.id, a);
      const result: Record<string, unknown> = { video: videoView(v), duplicate, edit: await editView(e.id) };
      if (v.status !== "ready") {
        result.note = "Videoul inca se importa. Editul e creat; ruleaza render sau schedule_post dupa wait_for.";
        return result;
      }
      if (a.captions !== false && v.hasAudio && !(await transcripts.getTranscript(videoId))) result.note = "Transcrierea nu e gata inca: randarile pornite acum ies fara subtitrari. Pentru subtitrari, foloseste wait_for cu requireTranscript inainte de render.";
      const target = a.pageIds ?? "all";
      if (a.caption && a.schedule && target !== "master") {
        result.post = postView(await posts.createPost(toPostInput({ editId: e.id, pageIds: target, caption: a.caption, hashtags: a.hashtags, schedule: a.schedule })));
      } else {
        result.renders = await renders.enqueueRenders(e.id, target === "master" ? null : target);
      }
      return result;
    },
  );

  // ---------------- Workspaces si continut ----------------

  tool(
    "list_workspaces",
    "Workspace-urile (brandurile) cu clientul (al cui e: ex. Sabin, Mama, Tata) si Paginile lor.",
    {},
    async () => {
      const [wss, pgs, clients] = await Promise.all([workspacesSvc.listWorkspaces(), pagesSvc.listPages(), clientsSvc.listClients()]);
      return wss.map((w) => ({ id: w.id, name: w.name, client: clients.find((c) => c.id === w.clientId)?.name ?? null, pages: pgs.filter((p) => p.workspaceId === w.id).map((p) => ({ id: p.id, name: p.name, platform: p.platform, repurpose: p.repurpose })) }));
    },
    { readOnlyHint: true },
  );

  tool(
    "assign_client",
    "Pune workspaces la un client (al cui e brandul: ex. Sabin, Mama, Tata), dupa nume. Clientul se creeaza daca nu exista. client gol = scoate clientul. Fara workspaceIds = doar creeaza clientul. Intoarce toti clientii.",
    { client: z.string().max(60), workspaceIds: z.array(z.string()).max(500).optional() },
    async ({ client, workspaceIds }) => {
      const name = client.trim();
      const found = name ? (await clientsSvc.listClients()).find((c) => c.name.toLowerCase() === name.toLowerCase()) : undefined;
      const target = name ? (found ?? (await clientsSvc.createClient({ name }))) : null;
      const assigned = await clientsSvc.assignWorkspacesToClient(workspaceIds ?? [], target?.id ?? null);
      return { assigned, clients: (await clientsSvc.listClients()).map((c) => ({ id: c.id, name: c.name })) };
    },
  );

  tool(
    "assign_content",
    "Pune clipuri intr-un workspace si, optional, le aloca unor Pagini (continutul din care posteaza).",
    { videoIds: z.array(z.string()).min(1).max(500), workspaceId: z.string().optional(), pageIds: z.array(z.string()).max(500).optional() },
    async ({ videoIds, workspaceId, pageIds }) => ({
      moved: workspaceId ? await content.assignVideosToWorkspace(videoIds, workspaceId) : 0,
      assigned: pageIds?.length ? await content.assignContentToPages(pageIds, videoIds) : 0,
    }),
  );

  tool(
    "add_text_overlays",
    "Adauga hook-uri (text overlays, in engleza) pe un workspace. Fara videoIds = account overlays pentru Paginile din pageIds (gol = toate). Cu videoIds = fixate pe acele clipuri (au prioritate la randare).",
    {
      workspaceId: z.string(),
      texts: z.array(z.string().min(1).max(200)).min(1).max(200),
      tags: z.array(z.string()).max(20).optional(),
      pageIds: z.array(z.string()).max(500).optional(),
      videoIds: z.array(z.string()).max(500).optional(),
    },
    async (a) => ({ created: await content.createOverlays({ ...a, tags: a.tags ?? [], pageIds: a.pageIds ?? [] }) }),
  );

  tool(
    "add_post_descriptions",
    "Adauga descrieri de postare (caption-uri, in engleza) pe un workspace; se aleg automat per Pagina cand programezi fara caption.",
    {
      workspaceId: z.string(),
      texts: z.array(z.string().min(1).max(2200)).min(1).max(100),
      tags: z.array(z.string()).max(20).optional(),
      pageIds: z.array(z.string()).max(500).optional(),
    },
    async (a) => ({ created: await content.createDescriptions({ ...a, tags: a.tags ?? [], pageIds: a.pageIds ?? [] }) }),
  );

  tool(
    "update_page_profile",
    "Bio, linkuri, repurposing si autopilot pentru o Pagina. autopilot=true + postsPerDay: Pagina posteaza singura, rotind clipurile alocate. repurpose=true: fiecare upload primeste un fisier nou (taiere aleatoare 0.2-1s + mici modificari).",
    {
      pageId: z.string(),
      bio: z.string().max(500).nullable().optional(),
      bioLink: z.string().max(500).nullable().optional(),
      profileUrl: z.string().max(500).nullable().optional(),
      storyLink: z.string().max(500).nullable().optional(),
      repurpose: z.boolean().optional(),
      autopilot: z.boolean().optional().describe("Pagina isi umple singura coada rotind clipurile alocate (assign_content), postsPerDay pe zi"),
      postsPerDay: z.number().int().min(1).max(50).optional(),
      // Unii clienti MCP trimit "true"/"2" ca text: acceptam si asa.
      warmup: z
        .preprocess((v) => (v === "true" ? true : v === "false" ? false : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v), z.union([z.boolean(), z.number().int().min(1).max(6)]))
        .optional()
        .describe("Incalzire Pagina noua (1, 2, 3, 3, 3, 3 postari pe zi, apoi postsPerDay): true = porneste de azi, false = sari peste, 1-6 = azi e ziua N a incalzirii. Porneste singura cand autopilotul e pornit pe o Pagina fara postari publicate."),
    },
    async ({ pageId, ...rest }) => {
      const clean = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
      const p = await pagesSvc.updatePage(pageId, clean);
      if (!p) throw new Error("Pagina inexistenta");
      return { id: p.id, name: p.name, bio: p.bio, bioLink: p.bioLink, profileUrl: p.profileUrl, storyLink: p.storyLink, repurpose: p.repurpose, autopilot: p.autopilot, postsPerDay: p.postsPerDay, warmupFrom: p.warmupFrom };
    },
  );

  // ---------------- AI Influencer (doar admin) ----------------

  tool(
    "set_ai_influencer",
    "Marcheaza un cont FB / IG ca AI Influencer (personaj AI) si ii schimba regulile. Marcarea NU porneste nimic: autopilot e separat, oprit implicit. " +
      "Un cont marcat nu mai e atins de autopilotul de produse si nici de split test. aiInfluencer=false scoate marcajul si anuleaza reluarile programate.",
    {
      pageId: z.string(),
      aiInfluencer: z.boolean().optional(),
      autopilot: z.boolean().optional().describe("Programeaza singur reluarile; porneste-l doar cand o cere proprietarul"),
      minViews: z.number().int().min(1).optional().describe("De la cate views in primele 7 zile se considera ca un clip a prins"),
      countFrom: z.union([z.string(), z.number()]).optional().describe("Conteaza doar reel-urile postate dupa data asta (ISO sau ms). La marcare: momentul marcarii"),
      mirror: z.boolean().optional(),
      montage: z.boolean().optional(),
      info: z.boolean().optional(),
      sound: z.boolean().optional(),
    },
    ({ pageId, countFrom, ...rest }) => ai.updateAiPage(pageId, { ...rest, countFrom: toMs(countFrom) }),
  );

  tool(
    "ai_influencer_plan",
    "Planul de reluari. Cu pageId: fiecare reel original, daca a prins in 7 zile, ce variatii gratuite se pot face si de ce lipsesc celelalte, ce e deja reluat, ideile cu credite. " +
      "state=held: a ajuns la termen, dar asteapta si nu se posteaza neoglindit; `missing` spune ce trebuie completat (apare si inainte de ziua 7). " +
      "Fara pageId: toate conturile FB / IG si care sunt marcate. Nu programeaza si nu genereaza nimic.",
    { pageId: z.string().optional() },
    async ({ pageId }) => {
      if (!pageId) return ai.aiOverview();
      const [plan, library] = await Promise.all([ai.aiPlan(pageId), ai.listSounds()]);
      return { ...plan, items: plan.items.map((i) => ({ ...i, publishedAt: iso(i.publishedAt), dueAt: iso(i.dueAt) })), ...library };
    },
    { readOnlyHint: true },
  );

  tool(
    "ai_influencer_clip",
    "Pregateste un clip pentru reluare. text: burned (are scris in imagine) sau clean. Pentru oglindire, un clip burned are nevoie de cleanVideoId (acelasi clip fara scris, importat cu import_video) si de subtitles (SRT, sau \"\" daca nu are nevoie). " +
      "info = randuri noi pe ecran, scrise de noi, in engleza. Nu folosi hook-uri luate de la competitori.",
    {
      videoId: z.string(),
      text: z.enum(["unknown", "clean", "burned"]).optional(),
      cleanVideoId: z.string().nullable().optional(),
      subtitles: z.string().max(50_000).nullable().optional(),
      info: z.array(z.string().min(1).max(200)).max(4).optional(),
      caption: z.string().max(5000).nullable().optional().describe("Descrierea reluarii; null = cea originala"),
      soundAssetId: z.string().nullable().optional(),
      voiceAssetId: z.string().nullable().optional().describe("Doar vocea personajului; cu ea fundalul vechi dispare de tot"),
    },
    ({ videoId, ...kit }) => ai.updateClipKit(videoId, kit),
  );

  tool(
    "ai_influencer_reel",
    "Decizii pe un reel original din plan: link (leaga un reel postat de mana de clipul lui), approve (reia-l chiar daca views-urile din ziua 7 nu s-au citit sau pare deja reluat), dismiss (nu-l relua), restore, " +
      "credit (noteaza raspunsul proprietarului la o idee care costa credite; nu genereaza nimic).",
    {
      pageId: z.string(),
      externalId: z.string(),
      action: z.enum(["link", "approve", "dismiss", "restore", "credit"]),
      videoId: z.string().nullable().optional().describe("Pentru link; null scoate legatura"),
      key: z.string().optional().describe("Pentru credit: cheia ideii din plan"),
      answer: z.enum(["approved", "declined"]).nullable().optional().describe("Pentru credit"),
    },
    ({ pageId, externalId, ...a }) => ai.updateAiItem(pageId, externalId, ai.aiItemInput.parse(a)),
  );

  tool(
    "ai_influencer_sound",
    "Adauga un sunet de la un link direct (mp3, m4a, aac, wav, ogg): kind=sound e fundal nou pentru reluari, kind=voice e doar vocea unui clip. removeId sterge unul.",
    { url: z.string().url().optional(), kind: z.enum(["sound", "voice"]).default("sound"), name: z.string().max(120).optional(), removeId: z.string().optional() },
    async ({ url, kind, name, removeId }) => {
      await ai.assertAdmin();
      if (removeId) await ai.removeSound(removeId);
      if (url) {
        const got = await downloadToTemp(url);
        await assets.importSound(got.tmpPath, got.filename, kind, name);
      }
      return ai.listSounds();
    },
  );

  return server;
}
