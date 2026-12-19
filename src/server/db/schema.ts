import { sqliteTable, text, integer, real, index } from "drizzle-orm/sqlite-core";
import type { TemplateSpec, EditOverrides, HookItem } from "@/lib/template-schema";
import type { Word } from "@/lib/types";
import type { VariantParams } from "@/lib/variant";

const now = () => Date.now();

export const products = sqliteTable("products", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  sku: text("sku"),
  url: text("url"),
  image: text("image"),
  notes: text("notes"),
  description: text("description"),
  category: text("category"),
  price: real("price"),
  currency: text("currency").notNull().default("EUR"),
  status: text("status").notNull().default("active"), // active | testing | winner | paused | archived
  tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
  // Unghiuri de vanzare / hook-uri care merg pentru produs; se folosesc ca hook-uri implicite.
  angles: text("angles", { mode: "json" }).$type<string[]>().notNull().default([]),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().default(0).$defaultFn(now),
});

export const videos = sqliteTable(
  "videos",
  {
    id: text("id").primaryKey(),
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
    fps: real("fps"),
    hasAudio: integer("has_audio", { mode: "boolean" }).notNull().default(false),
    sizeBytes: integer("size_bytes"),
    status: text("status").notNull().default("importing"), // importing | ready | error
    error: text("error"),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
    createdAt: integer("created_at").notNull().$defaultFn(now),
  },
  (t) => [index("videos_sha_idx").on(t.sha256), index("videos_product_idx").on(t.productId)],
);

export const transcripts = sqliteTable("transcripts", {
  id: text("id").primaryKey(),
  videoId: text("video_id")
    .notNull()
    .unique()
    .references(() => videos.id, { onDelete: "cascade" }),
  model: text("model").notNull(),
  language: text("language"),
  words: text("words", { mode: "json" }).$type<Word[]>().notNull(),
  editedWords: text("edited_words", { mode: "json" }).$type<Word[] | null>(),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().$defaultFn(now),
});

export const templates = sqliteTable("templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  spec: text("spec", { mode: "json" }).$type<TemplateSpec>().notNull(),
  version: integer("version").notNull().default(1),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().$defaultFn(now),
});

/** Un cont Facebook conectat prin OAuth (al tau sau al unui membru din familie, ca tester). */
export const metaAccounts = sqliteTable("meta_accounts", {
  id: text("id").primaryKey(),
  fbUserId: text("fb_user_id").notNull().unique(),
  name: text("name").notNull(),
  label: text("label"),
  userTokenEnc: text("user_token_enc").notNull(),
  tokenExpiresAt: integer("token_expires_at"), // ms; null = nu expira
  scopes: text("scopes", { mode: "json" }).$type<string[]>().notNull().default([]),
  status: text("status").notNull().default("ok"), // ok | invalid
  lastError: text("last_error"),
  lastSyncAt: integer("last_sync_at"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().$defaultFn(now),
});

export const pages = sqliteTable("pages", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  platform: text("platform").notNull().default("facebook"), // facebook | instagram | youtube | tiktok
  handle: text("handle"),
  variantSalt: text("variant_salt").notNull(),
  defaultTemplateId: text("default_template_id").references(() => templates.id, { onDelete: "set null" }),
  hookPool: text("hook_pool", { mode: "json" }).$type<string[]>().notNull().default([]),
  allowMirror: integer("allow_mirror", { mode: "boolean" }).notNull().default(false),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  // Reguli de programare (anti-spam) per Pagina
  postsPerDay: integer("posts_per_day").notNull().default(3),
  minGapMinutes: integer("min_gap_minutes").notNull().default(150),
  activeFrom: integer("active_from").notNull().default(480), // minute din zi, ora locala a Paginii
  activeTo: integer("active_to").notNull().default(1320),
  timezone: text("timezone").notNull().default("Europe/Bucharest"),
  hashtags: text("hashtags", { mode: "json" }).$type<string[]>().notNull().default([]),
  // Conectare Meta: id-ul Paginii FB sau al contului IG Business, token-ul Paginii (criptat)
  externalId: text("external_id"),
  metaAccountId: text("meta_account_id").references(() => metaAccounts.id, { onDelete: "set null" }),
  accessTokenEnc: text("access_token_enc"),
  avatarUrl: text("avatar_url"),
  linkedPageId: text("linked_page_id"), // pentru IG: Pagina FB de care e legat contul
  tokenStatus: text("token_status").notNull().default("none"), // none | ok | invalid | no_permission | missing
  connectedAt: integer("connected_at"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

export const assets = sqliteTable("assets", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(), // logo | music
  name: text("name").notNull(),
  path: text("path").notNull(),
  width: integer("width"),
  height: integer("height"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
});

export const edits = sqliteTable("edits", {
  id: text("id").primaryKey(),
  videoId: text("video_id")
    .notNull()
    .references(() => videos.id, { onDelete: "cascade" }),
  templateId: text("template_id").references(() => templates.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  overrides: text("overrides", { mode: "json" }).$type<EditOverrides>().notNull().default({}),
  hooks: text("hooks", { mode: "json" }).$type<HookItem[]>().notNull().default([]),
  trimStartMs: integer("trim_start_ms").notNull().default(0),
  trimEndMs: integer("trim_end_ms"),
  createdAt: integer("created_at").notNull().$defaultFn(now),
  updatedAt: integer("updated_at").notNull().$defaultFn(now),
});

export const renders = sqliteTable(
  "renders",
  {
    id: text("id").primaryKey(),
    editId: text("edit_id")
      .notNull()
      .references(() => edits.id, { onDelete: "cascade" }),
    pageId: text("page_id").references(() => pages.id, { onDelete: "set null" }),
    batchId: text("batch_id"),
    variantParams: text("variant_params", { mode: "json" }).$type<VariantParams>().notNull(),
    specSnapshot: text("spec_snapshot", { mode: "json" }).$type<TemplateSpec>().notNull(),
    outputPath: text("output_path"),
    thumbPath: text("thumb_path"),
    status: text("status").notNull().default("queued"), // queued | running | done | error | canceled
    progress: real("progress").notNull().default(0),
    error: text("error"),
    durationMs: integer("duration_ms"),
    sizeBytes: integer("size_bytes"),
    createdAt: integer("created_at").notNull().$defaultFn(now),
    finishedAt: integer("finished_at"),
  },
  (t) => [index("renders_edit_idx").on(t.editId)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(), // ingest | transcribe | render
    refId: text("ref_id"),
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("queued"), // queued | running | done | error | canceled
    progress: real("progress").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(2),
    priority: integer("priority").notNull().default(5),
    error: text("error"),
    lockedAt: integer("locked_at"),
    createdAt: integer("created_at").notNull().$defaultFn(now),
    finishedAt: integer("finished_at"),
  },
  (t) => [index("jobs_status_idx").on(t.status, t.priority, t.createdAt)],
);

export const posts = sqliteTable(
  "posts",
  {
    id: text("id").primaryKey(),
    editId: text("edit_id").references(() => edits.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    caption: text("caption").notNull().default(""), // accepta spintax {a|b} si {{page}}
    hashtags: text("hashtags", { mode: "json" }).$type<string[]>().notNull().default([]),
    firstComment: text("first_comment"),
    status: text("status").notNull().default("scheduled"), // draft | scheduled | done | partial | failed | canceled
    seed: text("seed").notNull(),
    createdAt: integer("created_at").notNull().$defaultFn(now),
    updatedAt: integer("updated_at").notNull().$defaultFn(now),
  },
  (t) => [index("posts_created_idx").on(t.createdAt)],
);

export const postTargets = sqliteTable(
  "post_targets",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    renderId: text("render_id").references(() => renders.id, { onDelete: "set null" }),
    caption: text("caption").notNull().default(""),
    scheduledAt: integer("scheduled_at"), // null = draft
    status: text("status").notNull().default("scheduled"), // draft | scheduled | publishing | published | failed | canceled
    attempts: integer("attempts").notNull().default(0),
    publisher: text("publisher"),
    externalId: text("external_id"),
    externalUrl: text("external_url"),
    error: text("error"),
    startedAt: integer("started_at"),
    publishedAt: integer("published_at"),
    createdAt: integer("created_at").notNull().$defaultFn(now),
  },
  (t) => [
    index("targets_due_idx").on(t.status, t.scheduledAt),
    index("targets_page_idx").on(t.pageId, t.scheduledAt),
    index("targets_post_idx").on(t.postId),
  ],
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>().notNull(),
  updatedAt: integer("updated_at").notNull().$defaultFn(now),
});
