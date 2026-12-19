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
});
