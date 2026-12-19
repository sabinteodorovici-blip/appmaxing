import fs from "node:fs";
import path from "node:path";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { fromStorageRel, storageDirs, toStorageRel } from "../config";
import { newId } from "@/lib/utils";
import { probe } from "../media/ffprobe";

const { assets } = schema;
const IMG_EXT = new Set([".png", ".webp", ".jpg", ".jpeg"]);

export async function importLogo(tmpPath: string, filename: string) {
  const ext = path.extname(filename).toLowerCase();
  if (!IMG_EXT.has(ext)) {
    fs.rmSync(tmpPath, { force: true });
    throw new Error("Logo-ul trebuie sa fie PNG (cu transparenta), WEBP sau JPG");
  }
  const id = newId("ast");
  const dest = path.join(storageDirs.logos, `${id}${ext}`);
  fs.renameSync(tmpPath, dest);
  let width: number | null = null;
  let height: number | null = null;
  try {
    const p = await probe(dest);
    width = p.width;
    height = p.height;
  } catch {
    /* imaginea ramane fara dimensiuni */
  }
  getDb()
    .insert(assets)
    .values({ id, kind: "logo", name: path.basename(filename, ext), path: toStorageRel(dest), width, height })
    .run();
  return getAsset(id)!;
}

export function listAssets(kind = "logo") {
  return getDb().select().from(assets).where(eq(assets.kind, kind)).orderBy(desc(assets.createdAt)).all();
}

export function getAsset(id: string) {
  return getDb().select().from(assets).where(eq(assets.id, id)).get() ?? null;
}

export function deleteAsset(id: string) {
  const a = getAsset(id);
  if (!a) return;
  fs.rmSync(fromStorageRel(a.path), { force: true });
  getDb().delete(assets).where(eq(assets.id, id)).run();
}
