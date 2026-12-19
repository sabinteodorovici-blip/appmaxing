import fs from "node:fs";
import path from "node:path";
import { desc, eq } from "drizzle-orm";
import { imageSize } from "image-size";
import { getDb, schema } from "../db/client";
import { newId } from "@/lib/utils";
import * as storage from "../storage";

const { assets } = schema;
const IMG_EXT = new Set([".png", ".webp", ".jpg", ".jpeg"]);

function readDimensions(file: string): { width: number | null; height: number | null } {
  try {
    // Fara ffprobe, ca sa mearga si pe Vercel (unde nu exista ffmpeg).
    const d = imageSize(new Uint8Array(fs.readFileSync(file)));
    return { width: d.width ?? null, height: d.height ?? null };
  } catch {
    return { width: null, height: null };
  }
}

export async function importLogo(tmpPath: string, filename: string) {
  const ext = path.extname(filename).toLowerCase();
  if (!IMG_EXT.has(ext)) {
    fs.rmSync(tmpPath, { force: true });
    throw new Error("Logo-ul trebuie sa fie PNG (cu transparenta), WEBP sau JPG");
  }
  const id = newId("ast");
  const { width, height } = readDimensions(tmpPath);
  const rel = `assets/logos/${id}${ext}`;
  await storage.putFile(rel, tmpPath);
  await getDb()
    .insert(assets)
    .values({ id, kind: "logo", name: path.basename(filename, ext), path: rel, width, height });
  return (await getAsset(id))!;
}

export async function listAssets(kind = "logo") {
  return getDb().select().from(assets).where(eq(assets.kind, kind)).orderBy(desc(assets.createdAt));
}

export async function getAsset(id: string) {
  const [row] = await getDb().select().from(assets).where(eq(assets.id, id)).limit(1);
  return row ?? null;
}

export async function deleteAsset(id: string) {
  const a = await getAsset(id);
  if (!a) return;
  await storage.remove(a.path);
  await getDb().delete(assets).where(eq(assets.id, id));
}
