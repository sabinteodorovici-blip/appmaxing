import { beforeAll, describe, expect, it } from "vitest";

process.env.DATABASE_URL = "pglite://memory";
process.env.APP_PASSWORD = "setup-code-123";

describe("conturi si separarea datelor", async () => {
  const { getDb, schema } = await import("@/server/db/client");
  const { runAs } = await import("@/server/scope");
  const users = await import("@/server/services/users");
  const pages = await import("@/server/services/pages");
  const ws = await import("@/server/services/workspaces");
  const { createSessionValue, verifySessionValue } = await import("@/server/auth");
  const db = getDb();
  beforeAll(async () => {
    const { runMigrations } = await import("@/server/db/client");
    await runMigrations();
  });

  it("primul cont cere codul de setup, devine admin si preia datele vechi", async () => {
    await db.insert(schema.pages).values({ id: "old_page", name: "Old Page", variantSalt: "s" });
    await expect(users.signup({ name: "Owner", email: "owner@example.com", password: "password123", setupCode: "wrong" })).rejects.toThrow(/setup code/);
    const owner = await users.signup({ name: "Owner", email: "owner@example.com", password: "password123", setupCode: "setup-code-123" });
    expect(owner.role).toBe("admin");
    const [p] = await db.select().from(schema.pages);
    expect(p.ownerId).toBe(owner.id);
  });

  it("al doilea cont e user normal si nu vede datele altora", async () => {
    const client = await users.signup({ name: "Client", email: "client@example.com", password: "password123" });
    expect(client.role).toBe("user");
    const owner = (await users.login("owner@example.com", "password123"))!;

    await runAs(client.id, async () => {
      const w = await ws.createWorkspace({ name: "Client WS" });
      await pages.createPage({ name: "Client Page", workspaceId: w.id });
    });
    const clientPages = await runAs(client.id, () => pages.listPages());
    const ownerPages = await runAs(owner.id, () => pages.listPages());
    expect(clientPages.map((p) => p.name)).toEqual(["Client Page"]);
    expect(ownerPages.map((p) => p.name)).toEqual(["Old Page"]);
    expect(await runAs(owner.id, () => ws.listWorkspaces())).toHaveLength(0);
    expect(await runAs(client.id, () => pages.getPage("old_page"))).toBeNull();
    expect(await runAs(client.id, () => pages.updatePage("old_page", { name: "hacked" }).catch(() => null))).toBeNull();
    expect((await runAs(owner.id, () => pages.getPage("old_page")))?.name).toBe("Old Page");
    await expect(runAs(client.id, () => pages.createPage({ name: "X", workspaceId: "nope" }))).rejects.toThrow();
  });

  it("parola gresita nu intra, sesiunea semnata se verifica", async () => {
    expect(await users.login("owner@example.com", "nope-nope")).toBeNull();
    const v = await createSessionValue("usr_x");
    expect(await verifySessionValue(v)).toBe("usr_x");
    expect(await verifySessionValue(v.replace(/.$/, (c) => (c === "a" ? "b" : "a")))).toBeNull();
  });

  it("login cu Google/Facebook: leaga contul existent dupa email, creeaza cont nou fara parola", async () => {
    const g = { id: "g-1", email: "owner@example.com", emailVerified: true, name: "Owner G", avatarUrl: "https://x/a.png" };
    const linked = await users.socialLogin("google", g);
    expect(linked.created).toBe(false);
    expect((await users.getUser(linked.user.id))?.googleId).toBe("g-1");
    // a doua oara se gaseste dupa id, chiar daca emailul s-a schimbat
    expect((await users.socialLogin("google", { ...g, email: "other@example.com" })).user.id).toBe(linked.user.id);

    // email neconfirmat: nu se leaga de contul existent
    await expect(users.socialLogin("google", { ...g, id: "g-2", email: "client@example.com", emailVerified: false })).rejects.toThrow(/verified/);

    const fb = await users.socialLogin("facebook", { id: "fb-9", email: "new@example.com", emailVerified: true, name: "New Person", avatarUrl: null });
    expect(fb.created).toBe(true);
    expect(fb.user.role).toBe("user");
    expect(users.publicUser(fb.user).hasPassword).toBe(false);
    expect(await users.login("new@example.com", "")).toBeNull();
    await users.changePassword(fb.user.id, "", "brand-new-pass");
    expect(await users.login("new@example.com", "brand-new-pass")).not.toBeNull();

    await expect(users.socialLogin("facebook", { id: "fb-10", email: null, emailVerified: false, name: "No Mail", avatarUrl: null })).rejects.toThrow(/email/);
    process.env.SIGNUPS_DISABLED = "1";
    await expect(users.socialLogin("google", { id: "g-3", email: "late@example.com", emailVerified: true, name: "Late", avatarUrl: null })).rejects.toThrow(/closed/);
    delete process.env.SIGNUPS_DISABLED;
  });
});
