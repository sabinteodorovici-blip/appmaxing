// O singura data (2026-12-20): stilul nou al hook-urilor, ca la competitori.
// - toate template-urile: text normal (fara UPPERCASE), font TikTok Sans ExtraBold, contur subtire
// - editurile: scoate suprascrierile vechi de font/uppercase
// - overlay-uri: "Comment "KEYWORD" ..." scos de pe video (ramane in descriere); " Me: 😂" devine bloc separat (" || Me: 😂")
// - editurile clipurilor din workspace-urile cu CTA: hook nou "Get yours here 👇🏻" jos, de la secunda 3
// - randarile postarilor inca programate sunt refacute cu stilul nou
// Rulare pe Mac:  npx tsx scripts/restyle-hooks.ts [--dry] --cta-ws ws_...,ws_...
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const HOOK_STYLE = { font: "TikTok Sans ExtraBold", size: 82, outlineWidth: 3, shadow: 0, uppercase: false, box: false, color: "#FFFFFF", outlineColor: "#000000" } as const;
const CTA = { text: "Get yours here 👇🏻", variants: [] as string[], startMs: 3000, endMs: null, y: 0.77, align: "center" as const };

/** Textul unui hook in stilul nou. */
export function restyleText(t: string) {
  let s = t
    .split(/\r?\n/)
    .filter((l) => !/^\s*comment\s+["“]?[A-Z0-9]+["”]?\s+(to|for)\b/i.test(l))
    .join("\n")
    .trim();
  s = s.replace(/\s+(Me:\s*\S+)\s*$/u, " || $1");
  return s;
}

async function main() {
  const dry = process.argv.includes("--dry");
  const ctaArg = process.argv[process.argv.indexOf("--cta-ws") + 1] ?? "";
  const ctaWs = process.argv.includes("--cta-ws") ? ctaArg.split(",").filter(Boolean) : [];
  const { getDb, schema, closeDb } = await import("../src/server/db/client");
  const { enqueue } = await import("../src/server/jobs/queue");
  const { eq, inArray } = await import("drizzle-orm");
  const db = getDb();
  const { templates, edits, videos, textOverlays, renders, postTargets } = schema;
  const log = (...a: unknown[]) => console.log(dry ? "[dry]" : "[ok]", ...a);

  for (const t of await db.select().from(templates)) {
    const spec = { ...t.spec, hook: { ...t.spec.hook, ...HOOK_STYLE } };
    log("template", t.name);
    if (!dry) await db.update(templates).set({ spec }).where(eq(templates.id, t.id));
  }

  for (const o of await db.select().from(textOverlays)) {
    const text = restyleText(o.text);
    if (text === o.text) continue;
    log("overlay", JSON.stringify(o.text), "->", JSON.stringify(text));
    if (!dry) await db.update(textOverlays).set({ text }).where(eq(textOverlays.id, o.id));
  }

  const ctaVideos = ctaWs.length
    ? new Set((await db.select({ id: videos.id }).from(videos).where(inArray(videos.workspaceId, ctaWs))).map((v) => v.id))
    : new Set<string>();
  for (const e of await db.select().from(edits)) {
    const o = structuredClone(e.overrides ?? {});
    if (o.hook) for (const k of ["font", "size", "outlineWidth", "uppercase", "box", "shadow"] as const) delete o.hook[k];
    let hooks = e.hooks.map((h) => ({ ...h, text: restyleText(h.text), variants: h.variants.map(restyleText) }));
    if (ctaVideos.has(e.videoId) && !hooks.some((h) => h.y === CTA.y)) hooks = [...hooks, { id: "cta", ...CTA }];
    if (JSON.stringify(hooks) === JSON.stringify(e.hooks) && JSON.stringify(o) === JSON.stringify(e.overrides)) continue;
    log("edit", e.name, hooks.map((h) => h.text));
    if (!dry) await db.update(edits).set({ hooks, overrides: o, updatedAt: Date.now() }).where(eq(edits.id, e.id));
  }

  const rows = await db
    .select({ r: renders })
    .from(postTargets)
    .innerJoin(renders, eq(postTargets.renderId, renders.id))
    .where(eq(postTargets.status, "scheduled"));
  const seen = new Set<string>();
  for (const { r } of rows) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const specSnapshot = { ...r.specSnapshot, hook: { ...r.specSnapshot.hook, ...HOOK_STYLE } };
    const hookTexts = Object.fromEntries(Object.entries(r.variantParams.hookTexts ?? {}).map(([k, v]) => [k, restyleText(v)]));
    log("render", r.id);
    if (!dry) {
      await db
        .update(renders)
        .set({ specSnapshot, variantParams: { ...r.variantParams, hookTexts }, status: "queued", progress: 0, error: null })
        .where(eq(renders.id, r.id));
      await enqueue("render", r.id, {}, 5);
    }
  }
  console.log(`gata: ${seen.size} randari ${dry ? "de refacut" : "puse in coada"}`);
  await closeDb?.();
}

if (process.argv[1]?.endsWith("restyle-hooks.ts")) main().catch((e) => { console.error(e); process.exit(1); });
