import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import type { AddressInfo } from "node:net";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-meta-"));
process.env.DATABASE_URL = "pglite://memory";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.STORAGE_DRIVER = "local";
process.env.META_APP_ID = "app123";
process.env.META_APP_SECRET = "secret456";
process.env.META_GRAPH_VERSION = "v26.0";
process.env.META_POLL_MS = "5";
process.env.META_IG_LOGIN_CONFIG_ID = "igconf";
process.env.APP_URL = "http://localhost:3000";
process.env.APPMAXING_SECRET = "test-secret-0123456789abcdef";

/** Graph API simulat: suficient cat sa treaca prin toti pasii reali (OAuth, paginare, rupload, polling). */
type Call = { method: string; path: string; query: URLSearchParams; form: URLSearchParams; headers: http.IncomingHttpHeaders; bytes: number };
const calls: Call[] = [];
const state = { fbStatusPolls: 0, igPolls: 0, ruploadFailOnce: true, followers: 10, refuseLikes: false, reels: [] as Array<Record<string, unknown>>, rejectAi: false, statusUnreadable: 0, finishError: null as null | { code: number; message: string; status: number } };

const PAGES = [
  { id: "P1", name: "Gadgets Daily", access_token: "page-token-1", tasks: ["CREATE_CONTENT", "MANAGE"], picture: { data: { url: "https://x/p1.jpg" } },
    instagram_business_account: { id: "IG1", username: "gadgetsdaily", profile_picture_url: "https://x/ig1.jpg" } },
  { id: "P2", name: "Home Finds", access_token: "page-token-2", tasks: ["CREATE_CONTENT"] },
  { id: "P3", name: "Read Only Page", access_token: "page-token-3", tasks: ["ANALYZE"] },
];
let visiblePages = PAGES;
let igAssigned: Array<{ id: string; username: string }> = [];
const igScopes = ["instagram_basic", "instagram_content_publish", "instagram_manage_comments", "instagram_manage_insights", "instagram_manage_messages"];

function send(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const u = new URL(req.url!, "http://x");
    const raw = Buffer.concat(chunks);
    const isForm = (req.headers["content-type"] ?? "").includes("x-www-form-urlencoded");
    const form = new URLSearchParams(isForm ? raw.toString() : "");
    calls.push({ method: req.method!, path: u.pathname, query: u.searchParams, form, headers: req.headers, bytes: raw.length });
    const auth = (req.headers.authorization ?? "").replace(/^OAuth /, "");
    const p = u.pathname.replace(/^\/v26\.0\//, "");
    const q = u.searchParams;

    if (auth === "bad-token") return send(res, 400, { error: { message: "Error validating access token: Session has expired", code: 190, error_subcode: 463 } });
    if (state.rejectAi && form.has("is_ai_generated")) return send(res, 400, { error: { message: "(#100) Param is_ai_generated is not supported", code: 100 } });

    // Login direct cu Instagram: token de sistem, fara Pagini
    if (auth === "ig-direct") {
      if (p === "me/assigned_instagram_accounts") return send(res, 200, { data: igAssigned });
      if (p === "IG9") return send(res, 200, { id: "IG9", username: "dede.kitchen", name: "Dede", profile_picture_url: "https://x/ig9.jpg" });
      if (p === "IG9/content_publishing_limit") return send(res, 200, { data: [{ quota_usage: 0, config: { quota_total: 100 } }] });
      if (p === "IG9/media") return send(res, 200, { id: "CONT9" });
      if (u.pathname === "/ig-api-upload/v26.0/CONT9") return send(res, 200, { success: true });
      if (p === "CONT9") return send(res, 200, { id: "CONT9", status_code: "FINISHED" });
      if (p === "IG9/media_publish") return send(res, 200, { id: "MEDIA9" });
      if (p === "MEDIA9") return send(res, 200, { permalink: "https://www.instagram.com/reel/ig9/" });
      return send(res, 400, { error: { message: `Unsupported ${p}`, code: 100 } });
    }
    if (auth === "limited-token") return send(res, 400, { error: { message: "Application request limit reached", code: 4 } });

    // OAuth
    if (p === "oauth/access_token") {
      if (q.get("code") === "igcode") return send(res, 200, { access_token: "ig-direct", token_type: "bearer" });
      if (q.get("code")) {
        if (q.get("redirect_uri") !== "http://localhost:3000/api/meta/callback") return send(res, 400, { error: { message: "redirect_uri mismatch", code: 100 } });
        return send(res, 200, { access_token: "short-user-token", token_type: "bearer" });
      }
      if (q.get("grant_type") === "fb_exchange_token") return send(res, 200, { access_token: `long-${q.get("fb_exchange_token")}`, expires_in: 5184000 });
    }
    if (p === "debug_token" && q.get("input_token") === "ig-direct") return send(res, 200, { data: { is_valid: true, expires_at: 0, scopes: igScopes } });
    if (p === "debug_token") return send(res, 200, { data: { is_valid: true, expires_at: Math.floor(Date.now() / 1000) + 86400 * 50, scopes: ["pages_show_list"] } });
    if (p === "me" && req.method === "GET") return send(res, 200, { id: "U1", name: "Sabin T" });
    if (p === "me/permissions") return send(res, 200, { data: [{ permission: "pages_show_list", status: "granted" }, { permission: "pages_manage_posts", status: "granted" }, { permission: "instagram_content_publish", status: "declined" }] });
    if (p === "me/accounts") {
      // doua pagini de rezultate, ca sa testam paginarea
      if (q.get("after") === "c2") return send(res, 200, { data: visiblePages.slice(2) });
      return send(res, 200, { data: visiblePages.slice(0, 2), paging: visiblePages.length > 2 ? { next: `http://127.0.0.1:${port()}/v26.0/me/accounts?after=c2` } : {} });
    }

    if (p.endsWith("/insights") && p !== "M2/insights") return send(res, 200, { data: [{ name: q.get("metric"), values: [{ value: p === "M1/insights" ? 900 : 5 }] }] });
    if (p === "M2/insights") return send(res, 400, { error: { message: "Unsupported", code: 100 } });
    if (p.endsWith("/video_reels") && req.method === "GET") {
      if (q.get("fields")!.includes("likes") && state.refuseLikes) return send(res, 400, { error: { message: "(#100) Tried accessing nonexisting field", code: 100 } });
      return send(res, 200, { data: p.startsWith("P1/") ? state.reels : [] });
    }
    if (p === "IG1/media") {
      if (req.method === "GET") return send(res, 200, { data: [
        { id: "M1", media_type: "VIDEO", timestamp: new Date().toISOString().replace(/\.\d+Z/, "+0000"), like_count: 4, comments_count: 1, caption: "Hi\nthere", permalink: "https://www.instagram.com/reel/m1/" },
        { id: "M2", media_type: "IMAGE", timestamp: new Date().toISOString() },
      ] });
    }
    const node = PAGES.find((x) => x.id === p || x.instagram_business_account?.id === p);
    if (node && req.method === "GET") return send(res, 200, node.id === p ? { id: p, name: node.name, followers_count: state.followers, picture: node.picture } : { id: p, username: node.instagram_business_account!.username, followers_count: 77 });

    // Facebook Reels
    if (p === "P1/video_reels" && form.get("upload_phase") === "start") return send(res, 200, { video_id: "VID1", upload_url: "https://rupload.facebook.com/video-upload/v26.0/VID1" });
    if (p === "P1/video_reels" && form.get("upload_phase") === "finish") {
      if (state.finishError) return send(res, state.finishError.status, { error: state.finishError });
      return send(res, 200, { success: true });
    }
    if (u.pathname === "/video-upload/v26.0/VID1") {
      if (state.ruploadFailOnce) {
        state.ruploadFailOnce = false;
        return send(res, 500, { debug_info: { type: "PartialRequestError" } });
      }
      return send(res, 200, { success: true });
    }
    if (p === "VID1" && q.get("fields") === "status") {
      if (state.statusUnreadable > 0) {
        state.statusUnreadable--;
        return send(res, 400, { error: { message: "Unsupported get request. Object with ID 'VID1' does not exist", code: 100 } });
      }
      state.fbStatusPolls++;
      const done = state.fbStatusPolls > 2;
      return send(res, 200, { id: "VID1", status: { video_status: done ? "ready" : "processing", uploading_phase: { status: "complete", bytes_transfered: 0 }, processing_phase: { status: done ? "complete" : "in_progress" }, publishing_phase: { status: done ? "complete" : "not_started" } } });
    }
    if (p === "VID1" && q.get("fields") === "permalink_url") return send(res, 200, { permalink_url: "/reel/VID1" });
    if (p === "VID1/comments") return send(res, 200, { id: "C1" });

    // Instagram
    if (p === "IG1/content_publishing_limit") return send(res, 200, { data: [{ quota_usage: 3, config: { quota_total: 100, quota_duration: 86400 } }] });
    if (p === "IG1/media") return send(res, 200, { id: "CONT1", uri: "https://rupload.facebook.com/ig-api-upload/v26.0/CONT1" });
    if (u.pathname === "/ig-api-upload/v26.0/CONT1") return send(res, 200, { success: true, message: "Upload successful." });
    if (p === "CONT1") {
      state.igPolls++;
      return send(res, 200, { id: "CONT1", status_code: state.igPolls > 1 ? "FINISHED" : "IN_PROGRESS" });
    }
    if (p === "IG1/media_publish") return send(res, 200, { id: "MEDIA1" });
    if (p === "MEDIA1") return send(res, 200, { permalink: "https://www.instagram.com/reel/abc/" });
    if (p === "MEDIA1/comments") return send(res, 200, { id: "IGC1" });

    send(res, 404, { error: { message: `Necunoscut: ${req.method} ${u.pathname}`, code: 100 } });
  });
});
const port = () => (server.address() as AddressInfo).port;

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.META_GRAPH_URL = `http://127.0.0.1:${port()}`;
  process.env.META_RUPLOAD_URL = `http://127.0.0.1:${port()}`;
  process.env.META_DIALOG_URL = "https://www.facebook.com";
});
afterAll(() => server.close());

describe("Meta: conectare si publicare", async () => {
  const { encrypt, decrypt } = await import("@/server/meta/crypto");
  const accounts = await import("@/server/meta/accounts");
  const { createPage, getPage, listPages, publicPage } = await import("@/server/services/pages");
  const { publishToMeta, metaPublisher } = await import("@/server/meta/publisher");
  const { PublishError } = await import("@/server/publish/types");
  const { getDb, schema } = await import("@/server/db/client");
  const { eq } = await import("drizzle-orm");
  beforeAll(async () => {
    const { runMigrations } = await import("@/server/db/client");
    await runMigrations();
  });

  const video = path.join(tmp, "reel.mp4");
  fs.writeFileSync(video, Buffer.alloc(256 * 1024, 7));
  const req = async (pageId: string, extra: Partial<Parameters<typeof publishToMeta>[0]> = {}) => ({
    targetId: "t1", postId: "p1", page: (await getPage(pageId))!, videoFile: video, thumbFile: null,
    caption: "Best gadget #fyp", firstComment: "Link in bio", title: "", signal: new AbortController().signal, ...extra,
  });
  const byExt = async (platform: string, ext: string) => (await listPages()).find((p) => p.platform === platform && p.externalId === ext)!;

  it("cripteaza token-urile si detecteaza modificarea", async () => {
    const enc = encrypt("EAAB-secret");
    expect(enc).not.toContain("EAAB");
    expect(decrypt(enc)).toBe("EAAB-secret");
    const parts = enc.split(":");
    parts[3] = Buffer.from("altceva").toString("base64");
    expect(() => decrypt(parts.join(":"))).toThrow(/decrypted/);
  });

  it("construieste URL-ul de login cu permisiunile si redirect-ul corect", async () => {
    const u = new URL(accounts.loginUrl("st4te"));
    expect(u.origin + u.pathname).toBe("https://www.facebook.com/v26.0/dialog/oauth");
    expect(u.searchParams.get("client_id")).toBe("app123");
    expect(u.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/meta/callback");
    expect(u.searchParams.get("state")).toBe("st4te");
    expect(u.searchParams.get("scope")).toContain("instagram_content_publish");
    expect(u.searchParams.get("scope")).toContain("pages_manage_posts");
  });

  it("callback-ul OAuth schimba codul, salveaza contul si importa Paginile + IG", async () => {
    (await createPage({ name: "gadgets daily", platform: "facebook", hookPool: ["Hook manual"] })); // adaugata manual inainte
    const { GET } = await import("@/app/api/meta/callback/route");
    const { NextRequest } = await import("next/server");
    const bad = await GET(new NextRequest("http://localhost:3000/api/meta/callback?code=abc&state=altul", { headers: { cookie: "meta_oauth_state=st4te" } }));
    expect(bad.headers.get("location")).toContain("error=");

    const res = await GET(new NextRequest("http://localhost:3000/api/meta/callback?code=abc&state=st4te", { headers: { cookie: "meta_oauth_state=st4te; meta_oauth_label=Eu" } }));
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/connections");
    expect(loc.searchParams.get("ok")).toBe("Sabin T");
    expect(loc.searchParams.get("fb")).toBe("3");
    expect(loc.searchParams.get("ig")).toBe("1");
    expect(loc.searchParams.get("linked")).toBe("1");

    const [acc] = await accounts.listAccounts();
    expect(acc.name).toBe("Sabin T");
    expect(acc.label).toBe("Eu");
    expect(acc.facebookPages).toBe(3);
    expect(acc.instagramAccounts).toBe(1);
    expect(acc.missingScopes).toContain("instagram_content_publish");
    expect(acc.tokenExpiresAt).toBeGreaterThan(Date.now() + 50 * 86400_000);
    expect(JSON.stringify(acc)).not.toContain("long-short-user-token");
    const raw = (await getDb().select().from(schema.metaAccounts).limit(1))[0]!;
    expect(decrypt(raw.userTokenEnc)).toBe("long-short-user-token");

    const p1 = (await byExt("facebook", "P1"));
    expect(p1.name).toBe("Gadgets Daily"); // Pagina manuala, cu hook-urile ei si numele din Meta
    expect(p1.hookPool).toEqual(["Hook manual"]);
    expect(p1.tokenStatus).toBe("ok");
    expect(decrypt(p1.accessTokenEnc!)).toBe("page-token-1");
    const ig = (await byExt("instagram", "IG1"));
    expect(ig.name).toBe("@gadgetsdaily");
    expect(ig.linkedPageId).toBe(p1.id);
    expect(decrypt(ig.accessTokenEnc!)).toBe("page-token-1");
    expect((await byExt("facebook", "P3")).tokenStatus).toBe("no_permission");
    expect((await listPages()).filter((p) => p.platform === "facebook")).toHaveLength(3);

    // token-ul nu iese prin API
    const api = await import("@/app/api/pages/route");
    const body = await (await api.GET()).text();
    expect(body).not.toContain("accessTokenEnc");
    expect(body).not.toContain("v1:");
    expect(publicPage(p1).connected).toBe(true);
  });

  it("resincronizarea nu dubleaza si marcheaza Paginile pierdute", async () => {
    const [acc] = await accounts.listAccounts();
    await accounts.syncAccount(acc.id);
    expect(await listPages()).toHaveLength(4);
    visiblePages = PAGES.filter((p) => p.id !== "P2");
    const r = await accounts.syncAccount(acc.id);
    expect(r.lost).toBe(1);
    expect((await byExt("facebook", "P2")).tokenStatus).toBe("missing");
    expect(metaPublisher.canPublish((await byExt("facebook", "P2")))).toBe(false);
    visiblePages = PAGES;
    await accounts.syncAccount(acc.id);
    expect((await byExt("facebook", "P2")).tokenStatus).toBe("ok");
    const chk = await accounts.checkAccount(acc.id);
    expect(chk.ok).toBe(true);
  });

  it("o Pagina redenumita pe Facebook sau Instagram isi schimba numele la Sync si singura, din cron", async () => {
    const [acc] = await accounts.listAccounts();
    const ig = PAGES[0].instagram_business_account!;
    const p1 = await byExt("facebook", "P1");
    const names = async () => [(await byExt("facebook", "P1")).name, (await byExt("instagram", "IG1")).name, (await byExt("instagram", "IG1")).handle];
    try {
      PAGES[0].name = "One More Walk";
      ig.username = "onemorewalk";
      await accounts.syncAccount(acc.id);
      expect(await names()).toEqual(["One More Walk", "@onemorewalk", "@onemorewalk"]);
      expect((await byExt("facebook", "P1")).id).toBe(p1.id);
      expect((await byExt("facebook", "P1")).hookPool).toEqual(["Hook manual"]);

      PAGES[0].name = "Mindtug";
      ig.username = "mindtug";
      expect((await accounts.refreshPageNames()).map((r) => r.to).sort()).toEqual(["@mindtug", "Mindtug"]);
      expect(await names()).toEqual(["Mindtug", "@mindtug", "@mindtug"]);
      expect(await accounts.refreshPageNames()).toEqual([]);
    } finally {
      PAGES[0].name = "Gadgets Daily";
      ig.username = "gadgetsdaily";
      await accounts.refreshPageNames();
    }
  });

  it("Resync corecteaza nume, followeri si views (si la clipurile postate manual) si spune ce s-a schimbat", async () => {
    const { resyncMeta } = await import("@/server/meta/resync");
    const { pageStats, publishedOnPage } = await import("@/server/services/analytics");
    const created_time = new Date(Date.now() - 3600_000).toISOString().replace(/\.\d+Z/, "+0000");
    const p1 = await byExt("facebook", "P1");
    await getDb().insert(schema.posts).values({ id: "post_r", title: "Din AppMaxing", seed: "s" });
    await getDb().insert(schema.postTargets).values({ id: "tgt_r", postId: "post_r", pageId: p1.id, status: "published", publisher: "meta", externalId: "R1", publishedAt: Date.now() - 3600_000, views: 3 });
    const of = (r: Awaited<ReturnType<typeof resyncMeta>>, id: string) => r.pages.find((p) => p.pageId === id)!;
    const field = (c: { changes: Array<{ field: string; from: unknown; to: unknown }> }, f: string) => c.changes.find((x) => x.field === f);
    const stat = async () => (await pageStats({ days: 7 })).find((p) => p.id === p1.id)!;
    try {
      state.followers = 46;
      state.refuseLikes = true; // Meta refuza campurile in plus: views-urile vin oricum
      state.reels = [{ id: "R1", views: 100, created_time }, { id: "R2", views: 250, created_time, description: "Manual\n#dog" }];
      PAGES[0].name = "Impawster";
      const a = await resyncMeta();
      expect(a.accountErrors).toEqual([]);
      expect(of(a, p1.id).error).toBeNull();
      expect(field(of(a, p1.id), "name")).toMatchObject({ from: "Gadgets Daily", to: "Impawster" });
      expect(field(of(a, p1.id), "followers")).toMatchObject({ to: 46 });
      expect(field(of(a, p1.id), "views")).toMatchObject({ from: 0, to: 350 });
      expect(await stat()).toMatchObject({ name: "Impawster", followers: 46, viewsInRange: 350, postsInRange: 2, statsError: null }); // R1 nu se numara de doua ori
      expect((await publishedOnPage(p1.id, 7)).map((x) => x.views).sort()).toEqual([100, 250]);
      expect((await getDb().select().from(schema.postTargets).where(eq(schema.postTargets.id, "tgt_r")))[0].views).toBe(100);

      const ig = await byExt("instagram", "IG1");
      expect((await pageStats({ days: 7 })).find((p) => p.id === ig.id)).toMatchObject({ followers: 77, viewsInRange: 900, postsInRange: 1 });
      expect(of(a, (await byExt("facebook", "P3")).id).error).toMatch(/permission/);

      // O postare din AppMaxing stearsa de pe Pagina nu mai intra in cifre
      const old = Date.now() - 2 * 86_400_000;
      await getDb().insert(schema.postTargets).values({ id: "tgt_gone", postId: "post_r", pageId: p1.id, status: "published", publisher: "meta", externalId: "R0", publishedAt: old, views: 9999 });
      expect(of(await resyncMeta({ pageId: p1.id }), p1.id)).toMatchObject({ gonePosts: 1, unreadPosts: 0 });
      expect(await stat()).toMatchObject({ viewsInRange: 350, postsInRange: 2 });

      // Nimic schimbat, apoi un clip sters de pe Pagina
      expect(of(await resyncMeta({ pageId: p1.id }), p1.id).changes).toEqual([]);
      state.reels = state.reels.slice(0, 1);
      expect(field(of(await resyncMeta({ pageId: p1.id }), p1.id), "reels")).toEqual({ field: "reels", from: 2, to: 1 });

      // Meta nu raspunde: eroarea se vede, cifra veche nu trece drept proaspata
      const at = (await stat()).statsAt;
      await getDb().update(schema.pages).set({ accessTokenEnc: encrypt("limited-token") }).where(eq(schema.pages.id, p1.id));
      const { syncMetaStats } = await import("@/server/meta/stats");
      const bad = await syncMetaStats({ maxAgeMs: 0, pageId: p1.id });
      expect(bad.checks[0].error).toMatch(/limit reached/);
      expect(await stat()).toMatchObject({ statsAt: at, statsError: "Application request limit reached" });
      expect((await resyncMeta()).pages.find((p) => p.pageId === p1.id)!.error).toBeNull(); // contul aduce token bun
      expect((await stat()).statsError).toBeNull();
    } finally {
      Object.assign(state, { reels: [], refuseLikes: false });
      PAGES[0].name = "Gadgets Daily";
      await accounts.refreshPageNames();
      await getDb().delete(schema.posts).where(eq(schema.posts.id, "post_r"));
    }
  });

  it("o Pagina eliminata nu revine la sincronizare, pana e permisa din nou", async () => {
    const { deletePages, restoreRemovedPages, countRemovedPages } = await import("@/server/services/pages");
    const [acc] = await accounts.listAccounts();
    expect(await deletePages([(await byExt("facebook", "P2")).id])).toBe(1);
    await accounts.syncAccount(acc.id);
    expect(await byExt("facebook", "P2")).toBeUndefined();
    expect(await countRemovedPages()).toBe(1);
    await restoreRemovedPages();
    await accounts.syncAccount(acc.id);
    expect((await byExt("facebook", "P2")).tokenStatus).toBe("ok");
  });

  it("publica un Reel pe Pagina Facebook (cu reluare upload si comentariu)", async () => {
    const p1 = (await byExt("facebook", "P1"));
    expect(metaPublisher.canPublish(p1)).toBe(true);
    const r = await publishToMeta((await req(p1.id)));
    expect(r).toEqual({ externalId: "VID1", url: "https://www.facebook.com/reel/VID1" });
    const uploads = calls.filter((c) => c.path === "/video-upload/v26.0/VID1");
    expect(uploads).toHaveLength(2); // prima a picat, a doua a reluat
    expect(uploads[1].headers.authorization).toBe("OAuth page-token-1");
    expect(uploads[1].headers.file_size).toBe(String(256 * 1024));
    expect(uploads[1].headers.offset).toBe("0");
    expect(uploads[1].bytes).toBe(256 * 1024);
    const finish = calls.find((c) => c.path === "/v26.0/P1/video_reels" && c.form.get("upload_phase") === "finish")!;
    expect(finish.form.get("video_state")).toBe("PUBLISHED");
    expect(finish.form.get("description")).toBe("Best gadget #fyp");
    expect(finish.form.get("video_id")).toBe("VID1");
    expect(finish.form.get("is_ai_generated")).toBe("true");
    expect(calls.find((c) => c.path === "/v26.0/VID1/comments")!.form.get("message")).toBe("Link in bio");
  });

  it("nu marcheaza esuat un Reel trimis daca Meta nu lasa starea sa fie citita", async () => {
    const p1 = await byExt("facebook", "P1");
    const ok = { externalId: "VID1", url: "https://www.facebook.com/reel/VID1" };
    state.ruploadFailOnce = false;

    // eroare trecatoare: mai intreaba
    state.statusUnreadable = 2;
    expect(await publishToMeta(await req(p1.id))).toEqual(ok);
    expect(state.statusUnreadable).toBe(0);

    // eroare care tine: reel-ul apare in lista Paginii, deci e publicat
    const reels = state.reels;
    state.statusUnreadable = 1e9;
    state.reels = [{ id: "VID1" }];
    expect(await publishToMeta(await req(p1.id))).toEqual(ok);

    // nici in lista pana la termen: eroare fara reincercare automata
    state.reels = [];
    process.env.META_PROCESS_TIMEOUT_MS = "30";
    const e = await publishToMeta(await req(p1.id)).catch((x) => x);
    expect(e.retryable).toBe(false);
    expect(e.message).toMatch(/duplicate/);
    delete process.env.META_PROCESS_TIMEOUT_MS;
    state.statusUnreadable = 0;
    state.reels = reels;
  });

  it("poate trimite ciorna pe Facebook (pentru teste)", async () => {
    state.fbStatusPolls = 10;
    const { draft } = { draft: true };
    await publishToMeta((await req((await byExt("facebook", "P1")).id, { firstComment: null })), { draft });
    const finishes = calls.filter((c) => c.path === "/v26.0/P1/video_reels" && c.form.get("upload_phase") === "finish");
    expect(finishes.at(-1)!.form.get("video_state")).toBe("DRAFT");
  });

  it("publica un Reel pe Instagram din fisier local (upload resumable)", async () => {
    const ig = (await byExt("instagram", "IG1"));
    const r = await publishToMeta((await req(ig.id)));
    expect(r).toEqual({ externalId: "MEDIA1", url: "https://www.instagram.com/reel/abc/" });
    const create = calls.find((c) => c.path === "/v26.0/IG1/media" && c.method === "POST")!;
    expect(create.form.get("media_type")).toBe("REELS");
    expect(create.form.get("upload_type")).toBe("resumable");
    expect(create.form.get("caption")).toBe("Best gadget #fyp");
    const up = calls.find((c) => c.path === "/ig-api-upload/v26.0/CONT1")!;
    expect(up.headers.authorization).toBe("OAuth page-token-1");
    expect(up.bytes).toBe(256 * 1024);
    expect(calls.find((c) => c.path === "/v26.0/IG1/media_publish")!.form.get("creation_id")).toBe("CONT1");
    expect(calls.some((c) => c.path === "/v26.0/MEDIA1/comments")).toBe(true);
  });

  it("clasifica erorile pentru scheduler", async () => {
    const p2 = (await byExt("facebook", "P2"));
    // token expirat -> nu reincerca, Pagina marcata
    await getDb().update(schema.pages).set({ accessTokenEnc: encrypt("bad-token") }).where(eq(schema.pages.id, p2.id));
    const e1 = await publishToMeta((await req(p2.id))).catch((e) => e);
    expect(e1).toBeInstanceOf(PublishError);
    expect(e1.retryable).toBe(false);
    expect(e1.message).toMatch(/Reconnect/);
    expect((await getPage(p2.id))!.tokenStatus).toBe("invalid");

    // limita de apeluri -> reincearca mai tarziu
    await getDb().update(schema.pages).set({ accessTokenEnc: encrypt("limited-token"), tokenStatus: "ok" }).where(eq(schema.pages.id, p2.id));
    const e2 = await publishToMeta((await req(p2.id))).catch((e) => e);
    expect(e2.retryable).toBe(true);
    expect(e2.retryAfterMs).toBeGreaterThan(0);

    // Pagina fara drept de postare -> eroare clara, fara apel la Meta
    const n = calls.length;
    const e3 = await publishToMeta((await req((await byExt("facebook", "P3")).id))).catch((e) => e);
    expect(e3.retryable).toBe(false);
    expect(calls.length).toBe(n);

    // eroare 500 la finish: postarea poate exista, nu reincercam automat
    state.finishError = { code: 2, message: "Service temporarily unavailable", status: 500 };
    state.fbStatusPolls = 10;
    const e4 = await publishToMeta((await req((await byExt("facebook", "P1")).id))).catch((e) => e);
    expect(e4.retryable).toBe(false);
    expect(e4.message).toMatch(/duplicate/);
    state.finishError = null;

    // fisier lipsa
    const e5 = await publishToMeta((await req((await byExt("facebook", "P1")).id, { videoFile: path.join(tmp, "nu-exista.mp4") }))).catch((e) => e);
    expect(e5.message).toMatch(/not found/);
  });

  it("nu publica nimic fara eticheta AI daca Meta o refuza (Facebook si Instagram)", async () => {
    state.rejectAi = true;
    for (const [platform, ext, step] of [["facebook", "P1", "/v26.0/P1/video_reels"], ["instagram", "IG1", "/v26.0/IG1/media"]] as const) {
      const from = calls.length;
      const e = await publishToMeta(await req((await byExt(platform, ext)).id)).catch((x) => x);
      expect(e).toBeInstanceOf(PublishError);
      expect(e.retryable).toBe(false);
      expect(e.message).toMatch(/refused the AI label, so nothing was published/);
      const made = calls.slice(from);
      const publishing = made.filter((c) => c.path === step && c.form.get("upload_phase") !== "start");
      expect(publishing).toHaveLength(1);
      expect(publishing[0].form.get("is_ai_generated")).toBe("true");
      expect(made.some((c) => c.path.endsWith("/media_publish"))).toBe(false);
    }
    state.rejectAi = false;
  });

  describe("login direct cu Instagram, fara Pagina Facebook", async () => {
    const { NextRequest } = await import("next/server");
    const cb = async () => {
      const { GET } = await import("@/app/api/meta/callback/route");
      const res = await GET(new NextRequest("http://localhost:3000/api/meta/callback?code=igcode&state=s", { headers: { cookie: "meta_oauth_state=s; meta_oauth_provider=instagram; meta_oauth_back=%2Fpages" } }));
      return new URL(res.headers.get("location")!);
    };

    it("trimite la adresa generata de Meta pentru Unified Login; Facebook ramane neschimbat", async () => {
      const { GET } = await import("@/app/api/meta/login/route");
      const res = await GET(new Request("http://localhost:3000/api/meta/login?provider=instagram&back=/pages"));
      const u = new URL(res.headers.get("location")!);
      expect(u.origin + u.pathname).toBe("https://www.facebook.com/dialog/oauth");
      expect(Object.fromEntries(u.searchParams)).toMatchObject({ client_id: "app123", config_id: "igconf", response_type: "code", override_default_response_type: "true", redirect_uri: "http://localhost:3000/api/meta/callback" });
      expect(res.headers.get("set-cookie")).toContain("meta_oauth_provider=instagram");
      const fb = await GET(new Request("http://localhost:3000/api/meta/login"));
      expect(new URL(fb.headers.get("location")!).pathname).toBe("/v26.0/dialog/oauth");
      expect(fb.headers.get("set-cookie")).toContain("meta_oauth_provider=facebook");
    });

    it("explica ce lipseste cand nu e permis niciun cont", async () => {
      const loc = await cb();
      expect(loc.pathname).toBe("/pages");
      expect(loc.searchParams.get("error")).toMatch(/Instagram Tester/);
    });

    it("conecteaza contul, publica Reel cu eticheta AI si nu il dubleaza la reconectare", async () => {
      igAssigned = [{ id: "IG9", username: "dede.kitchen" }];
      const loc = await cb();
      expect(loc.searchParams.get("ok")).toBe("@dede.kitchen");
      expect(loc.searchParams.get("ig")).toBe("1");
      const p = await byExt("instagram", "IG9");
      expect(p).toMatchObject({ name: "@dede.kitchen", tokenStatus: "ok", linkedPageId: null });
      expect(p.accessTokenEnc).not.toContain("ig-direct");
      const acc = (await accounts.listAccounts()).find((a) => a.provider === "instagram")!;
      expect(acc).toMatchObject({ name: "@dede.kitchen", tokenExpiresAt: null, missingScopes: [], instagramAccounts: 1 });

      const r = await publishToMeta(await req(p.id, { firstComment: null }));
      expect(r).toEqual({ externalId: "MEDIA9", url: "https://www.instagram.com/reel/ig9/" });
      const create = calls.find((c) => c.path === "/v26.0/IG9/media")!;
      expect(create.form.get("is_ai_generated")).toBe("true");
      expect(create.headers.authorization).toBe("OAuth ig-direct");

      await cb();
      expect((await accounts.listAccounts()).filter((a) => a.provider === "instagram")).toHaveLength(1);
      expect((await listPages()).filter((x) => x.externalId === "IG9")).toHaveLength(1);
      expect((await accounts.checkAccount(acc.id)).ok).toBe(true);
    });

    it("alt utilizator nu vede contul", async () => {
      const { runAs } = await import("@/server/scope");
      expect(await runAs("u_altul", () => accounts.listAccounts())).toHaveLength(0);
    });

    it("un cont eliminat revine doar la conectare explicita, iar deconectarea ii sterge token-ul", async () => {
      const { deletePages } = await import("@/server/services/pages");
      const acc = (await accounts.listAccounts()).find((a) => a.provider === "instagram")!;
      await deletePages([(await byExt("instagram", "IG9")).id]);
      await accounts.syncAccount(acc.id);
      expect(await byExt("instagram", "IG9")).toBeUndefined();
      await cb();
      expect((await byExt("instagram", "IG9")).tokenStatus).toBe("ok");
      await accounts.deleteAccount(acc.id);
      expect((await byExt("instagram", "IG9")).accessTokenEnc).toBeNull();
    });
  });

  it("deconectarea pastreaza Paginile, fara token", async () => {
    const [acc] = await accounts.listAccounts();
    await accounts.deleteAccount(acc.id);
    expect(await accounts.listAccounts()).toHaveLength(0);
    const p1 = (await byExt("facebook", "P1"));
    expect(p1.accessTokenEnc).toBeNull();
    expect(p1.tokenStatus).toBe("none");
    expect(metaPublisher.canPublish(p1)).toBe(false);
  });
});
