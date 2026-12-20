/**
 * Caption unic per Pagina: spintax {a|b|c} (poate fi imbricat), {{page}},
 * hashtag-uri amestecate si combinate cu cele ale Paginii.
 */
import { hash32, prng } from "./variant";
import { shuffle } from "./schedule";

/** Rezolva spintax-ul cu un generator dat. Acoladele fara | raman neschimbate. */
export function spin(text: string, rnd: () => number): string {
  let out = text;
  // Rezolvam din interior spre exterior.
  const re = /\{([^{}]*\|[^{}]*)\}/;
  for (let guard = 0; guard < 500; guard++) {
    const m = re.exec(out);
    if (!m) break;
    const opts = m[1].split("|");
    out = out.slice(0, m.index) + opts[Math.floor(rnd() * opts.length)] + out.slice(m.index + m[0].length);
  }
  return out;
}

/** Cate variante distincte poate produce un text (aproximativ, pentru UI). */
export function spinCount(text: string): number {
  let count = 1;
  let s = text;
  const re = /\{([^{}]*\|[^{}]*)\}/;
  for (let guard = 0; guard < 500; guard++) {
    const m = re.exec(s);
    if (!m) break;
    count *= m[1].split("|").length;
    s = s.slice(0, m.index) + "x" + s.slice(m.index + m[0].length);
  }
  return count;
}

export function normalizeTag(t: string) {
  const clean = t.trim().replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
  return clean ? `#${clean}` : "";
}

export function parseTags(s: string): string[] {
  return [...new Set(s.split(/[\s,]+/).map(normalizeTag).filter(Boolean))];
}

export type CaptionPage = { id: string; name: string; hashtags: string[]; link?: string | null; keyword?: string | null };

/**
 * Variabilele workspace-ului in descrieri: {{link}} (linkul produsului) si {{keyword}} (cuvantul din CTA).
 * Daca una lipseste, randurile care o contin dispar.
 */
export function fillVars(text: string, vars: Record<string, string | null | undefined>) {
  let out = text;
  for (const [k, v] of Object.entries(vars)) {
    const re = new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, "i");
    if (v?.trim()) out = out.replace(new RegExp(re.source, "gi"), v.trim());
    else out = out.split("\n").filter((l) => !re.test(l)).join("\n");
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

export function fillLink(text: string, link: string | null | undefined) {
  return fillVars(text, { link });
}

export function buildCaption(args: Parameters<typeof captionParts>[0]): string {
  const { body, tags } = captionParts(args);
  return [body, tags].filter(Boolean).join("\n\n");
}

function captionParts(args: {
  template: string;
  hashtags: string[];
  page: CaptionPage;
  seed: string;
  attempt?: number;
  maxTags?: number;
}) {
  const rnd = prng(hash32(`${args.seed}:${args.page.id}:${args.attempt ?? 0}`));
  const body = fillVars(spin(args.template, rnd).replace(/\{\{\s*page\s*\}\}/gi, args.page.name), { link: args.page.link, keyword: args.page.keyword }).trim();
  const tags = [...new Set([...args.hashtags, ...args.page.hashtags].map(normalizeTag).filter(Boolean))];
  const maxTags = args.maxTags ?? 8;
  // Fiecare Pagina primeste alta ordine si (daca sunt multe) alt subset de hashtag-uri.
  let picked = shuffle(tags, rnd);
  if (picked.length > maxTags) picked = picked.slice(0, Math.max(3, maxTags - Math.floor(rnd() * 3)));
  return { body, tags: picked.join(" ") };
}

/** Captions pentru toate Paginile, fara duplicate cand spintax-ul o permite. */
export function buildCaptions(args: { template: string; hashtags: string[]; pages: CaptionPage[]; seed: string }) {
  const usedBody = new Set<string>();
  const used = new Set<string>();
  const out: Record<string, string> = {};
  for (const page of args.pages) {
    // Intai cautam un text diferit; daca spintax-ul nu mai are combinatii, macar hashtag-uri diferite.
    let best: string | null = null;
    let fallback: string | null = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const p = captionParts({ ...args, page, attempt });
      const full = [p.body, p.tags].filter(Boolean).join("\n\n");
      if (!usedBody.has(p.body) && !used.has(full)) {
        best = full;
        usedBody.add(p.body);
        break;
      }
      if (fallback == null && !used.has(full)) fallback = full;
    }
    const c = best ?? fallback ?? buildCaption({ ...args, page });
    used.add(c);
    out[page.id] = c;
  }
  return out;
}
