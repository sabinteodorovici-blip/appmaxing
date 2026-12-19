import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "appmaxing-prod-"));
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "pglite://memory";
process.env.STORAGE_DRIVER = "local";
process.env.APPMAXING_STORAGE = path.join(tmp, "storage");
process.env.APPMAXING_DATA_DIR = tmp;

describe("biblioteca pe produse", async () => {
  const p = await import("@/server/services/products");
  const { getDb, schema, runMigrations } = await import("@/server/db/client");
  await runMigrations();

  async function fakeVideo(id: string, productId: string | null, tags: string[] = []) {
    await getDb().insert(schema.videos).values({ id, title: id, sha256: id, originalPath: `originals/${id}.mp4`, productId, tags, status: "ready" });
  }

  it("filtreaza pe categorie, status si tag; arhivatele sunt ascunse implicit", async () => {
    const a = await p.createProduct({ name: "Lamp", category: "Auto", tags: ["Viral", "#gadget"], status: "winner" });
    await p.createProduct({ name: "Brush", category: "Beauty", status: "testing" });
    await p.createProduct({ name: "Old", category: "Auto", status: "archived" });
    expect(a.tags).toEqual(["viral", "gadget"]);
    expect((await p.listProducts()).map((x) => x.name).sort()).toEqual(["Brush", "Lamp"]);
    expect((await p.listProducts({ status: "all" })).length).toBe(3);
    expect((await p.listProducts({ category: "Auto" })).map((x) => x.name)).toEqual(["Lamp"]);
    expect((await p.listProducts({ tag: "#Viral" })).map((x) => x.name)).toEqual(["Lamp"]);
    expect(await p.productCategories()).toEqual([{ name: "Auto", count: 2 }, { name: "Beauty", count: 1 }]);
    expect(await p.productStatusCounts()).toMatchObject({ winner: 1, testing: 1, archived: 1 });
    expect((await p.findProductByName("  lamp "))?.id).toBe(a.id);
  });

  it("muta videouri intre produse si gestioneaza taguri in masa", async () => {
    const lamp = (await p.findProductByName("Lamp"))!;
    const brush = (await p.findProductByName("Brush"))!;
    await fakeVideo("v1", lamp.id, ["a"]);
    await fakeVideo("v2", null);
    await fakeVideo("v3", null);
    expect(await p.assignVideosToProduct(["v2", "v3"], brush.id)).toBe(2);
    expect((await p.listProducts()).find((x) => x.id === brush.id)!.videoCount).toBe(2);
    expect(await p.tagVideos(["v1", "v2"], ["Hook Test", "a"], [])).toBe(2);
    expect(await p.tagVideos(["v1"], [], ["a"])).toBe(1);
    const v1 = (await getDb().select().from(schema.videos)).find((v) => v.id === "v1")!;
    expect(v1.tags).toEqual(["hook-test"]);
    expect(await p.assignVideosToProduct(["v3"], null)).toBe(1);
    await expect(p.assignVideosToProduct(["v1"], "prd_x")).rejects.toThrow();
    expect((await p.productSummary(brush.id))!.videos.map((v) => v.id)).toEqual(["v2"]);
  });

  it("stergerea produsului lasa videourile in biblioteca", async () => {
    const lamp = (await p.findProductByName("Lamp"))!;
    await p.deleteProduct(lamp.id);
    const v1 = (await getDb().select().from(schema.videos)).find((v) => v.id === "v1")!;
    expect(v1.productId).toBeNull();
  });
});
