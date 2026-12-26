import { pgTable, text, integer, doublePrecision, bigint, boolean, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import type { TemplateSpec, EditOverrides, HookItem } from "@/lib/template-schema";
import type { Word } from "@/lib/types";
import type { VariantParams } from "@/lib/variant";
import type { AiSettings, ClipKit } from "@/lib/ai-influencer";

export type PageInsights = {
  reach?: number | null;
  profileViews?: number | null;
  accountsEngaged?: number | null;
  interactions?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
  follows?: number | null;
  impressions?: number | null;
  at?: number;
};

const now = () => Date.now();
/** Timestamp in milisecunde (ca in versiunea SQLite), bigint in Postgres, number in TS. */
const ms = (name: string) => bigint(name, { mode: "number" });
/** Contul (clientul) caruia ii apartine randul. Null doar pentru datele vechi, revendicate de admin la creare. */
const owner = () => text("owner_id");

/** Conturile aplicatiei. Primul cont creat (sau cele din ADMIN_EMAILS) e admin. */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(), // lowercase
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(), // "" pentru conturile create doar cu Google/Facebook
  googleId: text("google_id").unique(),
  facebookId: text("facebook_id").unique(),
  avatarUrl: text("avatar_url"),
  role: text("role").notNull().default("user"), // admin | user
  status: text("status").notNull().default("active"), // active | disabled
  lastLoginAt: ms("last_login_at"),
  createdAt: ms("created_at").notNull().$defaultFn(now),
});

/** Clienti (ex. Sabin, Mama, Tata): al cui e fiecare workspace. Doar o eticheta in contul curent, nu un login separat. */
export const clients = pgTable(
  "clients",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    name: text("name").notNull(),
    color: text("color").notNull().default("#b8ff3c"),
    createdAt: ms("created_at").notNull().$defaultFn(now),
  },
  (t) => [index("clients_owner_idx").on(t.ownerId)],
);

/** Spatii de lucru (nise / branduri) care grupeaza Paginile. */
export const workspaces = pgTable(
  "workspaces",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    name: text("name").notNull(),
    color: text("color").notNull().default("#b8ff3c"),
    notes: text("notes"),
    /** Linkul produsului; inlocuieste {{link}} in descrieri. Gol = randurile cu {{link}} dispar. */
    productLink: text("product_link"),
    /** Cuvantul din CTA ("Comment PUP"); inlocuieste {{keyword}} in descrieri. */
    ctaKeyword: text("cta_keyword"),
    /** Clientul caruia ii apartine; null = fara client. */
    clientId: text("client_id").references(() => clients.id, { onDelete: "set null" }),
    createdAt: ms("created_at").notNull().$defaultFn(now),
  },
  (t) => [index("workspaces_owner_idx").on(t.ownerId)],
);

export const products = pgTable("products", {
  id: text("id").primaryKey(),
    ownerId: owner(),
  name: text("name").notNull(),
  sku: text("sku"),
  url: text("url"),
  image: text("image"),
  notes: text("notes"),
  description: text("description"),
  category: text("category"),
  price: doublePrecision("price"),
  currency: text("currency").notNull().default("EUR"),
  status: text("status").notNull().default("active"), // active | testing | winner | paused | archived
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  // Unghiuri de vanzare / hook-uri care merg pentru produs; se folosesc ca hook-uri implicite.
  angles: jsonb("angles").$type<string[]>().notNull().default([]),
  createdAt: ms("created_at").notNull().$defaultFn(now),
  updatedAt: ms("updated_at").notNull().default(0).$defaultFn(now),
});

export const videos = pgTable(
  "videos",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    productId: text("product_id").references(() => products.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    source: text("source").notNull().default("upload"), // upload | higgsfield | other
    sha256: text("sha256").notNull(),
    originalPath: text("original_path").notNull(), // relativ la storage/
    proxyPath: text("proxy_path"),
    thumbPath: text("thumb_path"),
    audioPath: text("audio_path"),
    width: integer("width"),
    height: integer("height"),
    durationMs: integer("duration_ms"),
    fps: doublePrecision("fps"),
    hasAudio: boolean("has_audio").notNull().default(false),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    status: text("status").notNull().default("importing"), // importing | ready | error
    error: text("error"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    // Workspace-ul (brandul) in care e clipul; null = nealocat
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
    // AI Influencer: varianta curata, subtitrarile, informatiile noi si sunetul folosite la reluare
    aiKit: jsonb("ai_kit").$type<ClipKit>(),
    createdAt: ms("created_at").notNull().$defaultFn(now),
  },
  (t) => [index("videos_sha_idx").on(t.sha256), index("videos_product_idx").on(t.productId), index("videos_workspace_idx").on(t.workspaceId)],
);

export const transcripts = pgTable("transcripts", {
  id: text("id").primaryKey(),
  videoId: text("video_id")
    .notNull()
    .unique()
    .references(() => videos.id, { onDelete: "cascade" }),
  model: text("model").notNull(),
  language: text("language"),
  words: jsonb("words").$type<Word[]>().notNull(),
  editedWords: jsonb("edited_words").$type<Word[] | null>(),
  createdAt: ms("created_at").notNull().$defaultFn(now),
  updatedAt: ms("updated_at").notNull().$defaultFn(now),
});

export const templates = pgTable("templates", {
  id: text("id").primaryKey(),
    ownerId: owner(),
  name: text("name").notNull(),
  spec: jsonb("spec").$type<TemplateSpec>().notNull(),
  version: integer("version").notNull().default(1),
  isDefault: boolean("is_default").notNull().default(false),
  // Workspace-urile in care e permis template-ul; gol = toate
  workspaceIds: jsonb("workspace_ids").$type<string[]>().notNull().default([]),
  createdAt: ms("created_at").notNull().$defaultFn(now),
  updatedAt: ms("updated_at").notNull().$defaultFn(now),
});

/** Un cont Facebook conectat prin OAuth (al tau sau al unui membru din familie, ca tester). */
export const metaAccounts = pgTable("meta_accounts", {
  id: text("id").primaryKey(),
    ownerId: owner(),
  // facebook = login Facebook (Pagini + IG legate); instagram = cont IG conectat direct (Unified Login), un rand per cont
  provider: text("provider").$type<"facebook" | "instagram">().notNull().default("facebook"),
  fbUserId: text("fb_user_id").notNull(), // la provider instagram: id-ul contului IG
  name: text("name").notNull(),
  label: text("label"),
  userTokenEnc: text("user_token_enc").notNull(),
  tokenExpiresAt: ms("token_expires_at"), // ms; null = nu expira
  scopes: jsonb("scopes").$type<string[]>().notNull().default([]),
  status: text("status").notNull().default("ok"), // ok | invalid
  lastError: text("last_error"),
  lastSyncAt: ms("last_sync_at"),
  createdAt: ms("created_at").notNull().$defaultFn(now),
  updatedAt: ms("updated_at").notNull().$defaultFn(now),
}, (t) => [uniqueIndex("meta_accounts_owner_fb_idx").on(t.ownerId, t.fbUserId)]);

export const pages = pgTable("pages", {
  id: text("id").primaryKey(),
    ownerId: owner(),
  name: text("name").notNull(),
  platform: text("platform").notNull().default("facebook"), // facebook | instagram | youtube | tiktok
  handle: text("handle"),
  variantSalt: text("variant_salt").notNull(),
  defaultTemplateId: text("default_template_id").references(() => templates.id, { onDelete: "set null" }),
  hookPool: jsonb("hook_pool").$type<string[]>().notNull().default([]),
  allowMirror: boolean("allow_mirror").notNull().default(false),
  active: boolean("active").notNull().default(true),
  // Reguli de programare (anti-spam) per Pagina
  postsPerDay: integer("posts_per_day").notNull().default(3),
  minGapMinutes: integer("min_gap_minutes").notNull().default(150),
  activeFrom: integer("active_from").notNull().default(480), // minute din zi, ora locala a Paginii
  activeTo: integer("active_to").notNull().default(1320),
  timezone: text("timezone").notNull().default("Europe/Bucharest"),
  hashtags: jsonb("hashtags").$type<string[]>().notNull().default([]),
  // Conectare Meta: id-ul Paginii FB sau al contului IG Business, token-ul Paginii (criptat)
  externalId: text("external_id"),
  metaAccountId: text("meta_account_id").references(() => metaAccounts.id, { onDelete: "set null" }),
  accessTokenEnc: text("access_token_enc"),
  avatarUrl: text("avatar_url"),
  linkedPageId: text("linked_page_id"), // pentru IG: Pagina FB de care e legat contul
  tokenStatus: text("token_status").notNull().default("none"), // none | ok | invalid | no_permission | missing
  connectedAt: ms("connected_at"),
  workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
  // Statistici aduse din Meta (sincronizare periodica)
  followers: integer("followers"),
  statsAt: ms("stats_at"),
  // De ce n-a putut fi citita Pagina ultima data (null = cifrele sunt bune); fara asta o cifra veche pare de acum
  statsError: text("stats_error"),
  // Ultimele cifre de cont aduse din Meta (reach, profile views, interactions...), ultimele 28 de zile
  insights: jsonb("insights").$type<PageInsights>(),
  // Profil: bio, link din bio, link de profil, link de tracking pentru story
  bio: text("bio"),
  bioLink: text("bio_link"),
  profileUrl: text("profile_url"),
  storyLink: text("story_link"),
  // Repurposing: fiecare upload primeste o varianta noua (taiere aleatoare 0.2-1s + mici modificari)
  repurpose: boolean("repurpose").notNull().default(false),
  // Autopilot: Pagina isi umple singura coada din clipurile alocate (tab Content), prin rotatie, postsPerDay pe zi
  autopilot: boolean("autopilot").notNull().default(false),
  // Incalzire: de cand creste treptat numarul de postari pe zi (1, 2, 3, 3, 3, 3, apoi postsPerDay). Null = fara incalzire
  warmupFrom: ms("warmup_from"),
  // Pagina ascunsa: apare doar pentru admin, dupa deblocarea cu parola secundara (ADMIN_VAULT_PASSWORD)
  hidden: boolean("hidden").notNull().default(false),
  // AI Influencer (doar admin): cont cu personaj AI. Are regulile lui de repostare (services/ai-influencer.ts), nu autopilotul de produse
  aiInfluencer: boolean("ai_influencer").notNull().default(false),
  aiSettings: jsonb("ai_settings").$type<AiSettings>(),
  // Shopify (optional): magazinul legat de Pagina, pentru vanzari
  shopifyDomain: text("shopify_domain"),
  shopifyTokenEnc: text("shopify_token_enc"),
  createdAt: ms("created_at").notNull().$defaultFn(now),
}, (t) => [index("pages_owner_idx").on(t.ownerId), index("pages_workspace_idx").on(t.workspaceId)]);

export const assets = pgTable("assets", {
  id: text("id").primaryKey(),
    ownerId: owner(),
  kind: text("kind").notNull(), // logo | music
  name: text("name").notNull(),
  path: text("path").notNull(),
  width: integer("width"),
  height: integer("height"),
  createdAt: ms("created_at").notNull().$defaultFn(now),
});

export const edits = pgTable("edits", {
  id: text("id").primaryKey(),
    ownerId: owner(),
  videoId: text("video_id")
    .notNull()
    .references(() => videos.id, { onDelete: "cascade" }),
  templateId: text("template_id").references(() => templates.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  overrides: jsonb("overrides").$type<EditOverrides>().notNull().default({}),
  hooks: jsonb("hooks").$type<HookItem[]>().notNull().default([]),
  trimStartMs: integer("trim_start_ms").notNull().default(0),
  trimEndMs: integer("trim_end_ms"),
  createdAt: ms("created_at").notNull().$defaultFn(now),
  updatedAt: ms("updated_at").notNull().$defaultFn(now),
});

export const renders = pgTable(
  "renders",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    editId: text("edit_id")
      .notNull()
      .references(() => edits.id, { onDelete: "cascade" }),
    pageId: text("page_id").references(() => pages.id, { onDelete: "set null" }),
    batchId: text("batch_id"),
    variantParams: jsonb("variant_params").$type<VariantParams>().notNull(),
    specSnapshot: jsonb("spec_snapshot").$type<TemplateSpec>().notNull(),
    outputPath: text("output_path"),
    thumbPath: text("thumb_path"),
    status: text("status").notNull().default("queued"), // queued | running | done | error | canceled
    progress: doublePrecision("progress").notNull().default(0),
    error: text("error"),
    durationMs: integer("duration_ms"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    createdAt: ms("created_at").notNull().$defaultFn(now),
    finishedAt: ms("finished_at"),
  },
  (t) => [index("renders_edit_idx").on(t.editId)],
);

export const jobs = pgTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(), // ingest | transcribe | render
    refId: text("ref_id"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("queued"), // queued | running | done | error | canceled
    progress: doublePrecision("progress").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(2),
    priority: integer("priority").notNull().default(5),
    error: text("error"),
    lockedAt: ms("locked_at"),
    createdAt: ms("created_at").notNull().$defaultFn(now),
    finishedAt: ms("finished_at"),
  },
  (t) => [index("jobs_status_idx").on(t.status, t.priority, t.createdAt), index("jobs_status_finished_idx").on(t.status, t.finishedAt)],
);

export const posts = pgTable(
  "posts",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    editId: text("edit_id").references(() => edits.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    caption: text("caption").notNull().default(""), // accepta spintax {a|b} si {{page}}
    hashtags: jsonb("hashtags").$type<string[]>().notNull().default([]),
    firstComment: text("first_comment"),
    status: text("status").notNull().default("scheduled"), // draft | scheduled | done | partial | failed | canceled
    seed: text("seed").notNull(),
    createdAt: ms("created_at").notNull().$defaultFn(now),
    updatedAt: ms("updated_at").notNull().$defaultFn(now),
  },
  (t) => [index("posts_created_idx").on(t.createdAt)],
);

export const postTargets = pgTable(
  "post_targets",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    renderId: text("render_id").references(() => renders.id, { onDelete: "set null" }),
    caption: text("caption").notNull().default(""),
    scheduledAt: ms("scheduled_at"), // null = draft
    status: text("status").notNull().default("scheduled"), // draft | scheduled | publishing | published | failed | canceled
    attempts: integer("attempts").notNull().default(0),
    publisher: text("publisher"),
    externalId: text("external_id"),
    externalUrl: text("external_url"),
    error: text("error"),
    startedAt: ms("started_at"),
    publishedAt: ms("published_at"),
    // Statistici ale postarii publicate (aduse din Meta)
    views: integer("views"),
    likes: integer("likes"),
    comments: integer("comments"),
    statsAt: ms("stats_at"),
    createdAt: ms("created_at").notNull().$defaultFn(now),
  },
  (t) => [
    index("targets_due_idx").on(t.status, t.scheduledAt),
    index("targets_page_idx").on(t.pageId, t.scheduledAt),
    index("targets_post_idx").on(t.postId),
  ],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: ms("updated_at").notNull().$defaultFn(now),
});

/** Semn de viata de la fiecare worker (Mac-ul tau sau un server), ca site-ul sa arate daca e pornit. */
export const workers = pgTable("workers", {
  id: text("id").primaryKey(), // numele masinii
  lastSeen: ms("last_seen").notNull(),
  startedAt: ms("started_at").notNull(),
  info: jsonb("info").$type<Record<string, unknown>>().notNull().default({}),
});

/** Cifre zilnice pe Pagina (urmaritori), pentru graficul "Followers over time". */
export const pageStatsDaily = pgTable(
  "page_stats_daily",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    day: text("day").notNull(), // YYYY-MM-DD (UTC)
    followers: integer("followers"),
    reach: integer("reach"),
    updatedAt: ms("updated_at").notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("page_stats_daily_pk").on(t.pageId, t.day)],
);

/** Cele mai noi reel-uri de pe Pagina, asa cum le da Meta: si cele postate manual, nu doar din AppMaxing. */
export const pageReels = pgTable(
  "page_reels",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    url: text("url"),
    title: text("title").notNull().default(""),
    thumbUrl: text("thumb_url"),
    views: integer("views"),
    likes: integer("likes"),
    comments: integer("comments"),
    publishedAt: ms("published_at"),
    updatedAt: ms("updated_at").notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("page_reels_pk").on(t.pageId, t.externalId), index("page_reels_published_idx").on(t.publishedAt)],
);

/** Clipurile alocate unei Pagini (continutul din care posteaza). */
export const pageContent = pgTable(
  "page_content",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    active: boolean("active").notNull().default(true),
    createdAt: ms("created_at").notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("page_content_page_video_idx").on(t.pageId, t.videoId), index("page_content_video_idx").on(t.videoId)],
);

/**
 * Text overlays (hook-uri) pe workspace. videoId null = "account overlay" (pentru Paginile din pageIds, gol = toate),
 * videoId setat = "content overlay", fixat pe un singur clip.
 */
export const textOverlays = pgTable(
  "text_overlays",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    videoId: text("video_id").references(() => videos.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    pageIds: jsonb("page_ids").$type<string[]>().notNull().default([]),
    active: boolean("active").notNull().default(true),
    uses: integer("uses").notNull().default(0),
    createdAt: ms("created_at").notNull().$defaultFn(now),
  },
  (t) => [index("text_overlays_ws_idx").on(t.workspaceId), index("text_overlays_video_idx").on(t.videoId)],
);

/** Descrieri de postare (caption) pe workspace; pageIds gol = toate Paginile workspace-ului. */
export const postDescriptions = pgTable(
  "post_descriptions",
  {
    id: text("id").primaryKey(),
    ownerId: owner(),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    pageIds: jsonb("page_ids").$type<string[]>().notNull().default([]),
    active: boolean("active").notNull().default(true),
    uses: integer("uses").notNull().default(0),
    createdAt: ms("created_at").notNull().$defaultFn(now),
  },
  (t) => [index("post_descriptions_ws_idx").on(t.workspaceId)],
);

/** AI Influencer: ce stim despre fiecare reel original de pe un cont marcat si reluarea lui (cel mult una). */
export const aiReposts = pgTable(
  "ai_reposts",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(), // reel-ul original, id-ul de la Meta
    // Cea mai mare cifra citita in primele 7 zile (+ o zi de gratie) si momentul citirii
    views7: integer("views_7"),
    views7At: ms("views_7_at"),
    // Clipul din biblioteca, legat de mana pentru reel-urile postate din afara AppMaxing
    videoId: text("video_id").references(() => videos.id, { onDelete: "set null" }),
    status: text("status").$type<"tracking" | "scheduled" | "dismissed">().notNull().default("tracking"),
    approved: boolean("approved").notNull().default(false), // adminul a cerut reluarea desi regula nu o poate confirma
    postId: text("post_id").references(() => posts.id, { onDelete: "set null" }),
    error: text("error"),
    // Raspunsul la propunerile care costa credite: cheie -> approved | declined. Nimic nu porneste de aici.
    creditAnswers: jsonb("credit_answers").$type<Record<string, "approved" | "declined">>().notNull().default({}),
    updatedAt: ms("updated_at").notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("ai_reposts_pk").on(t.pageId, t.externalId), index("ai_reposts_post_idx").on(t.postId)],
);
