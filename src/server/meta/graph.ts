import { metaConfig } from "../config";

/** Eroare intoarsa de Graph API, cu clasificare pentru retry / reconectare. */
export class MetaError extends Error {
  code: number | null;
  subcode: number | null;
  status: number;
  fbtraceId: string | null;
  /** Postarea poate sa fi ajuns deja pe Pagina; o reincercare ar putea dubla postarea. */
  ambiguous: boolean;
  constructor(message: string, opts: { code?: number | null; subcode?: number | null; status?: number; fbtraceId?: string | null; ambiguous?: boolean } = {}) {
    super(message);
    this.name = "MetaError";
    this.code = opts.code ?? null;
    this.subcode = opts.subcode ?? null;
    this.status = opts.status ?? 0;
    this.fbtraceId = opts.fbtraceId ?? null;
    this.ambiguous = opts.ambiguous ?? false;
  }
  /** Token expirat, revocat sau parola schimbata: trebuie reconectat contul. */
  get isAuth() {
    return this.code === 190 || this.code === 102 || (this.code === 10 && this.subcode === 2069007) || this.status === 401;
  }
  /** Lipsesc permisiuni (ex. pages_manage_posts nu a fost bifat la login). */
  get isPermission() {
    return this.code === 10 || this.code === 200 || (this.code != null && this.code >= 200 && this.code < 300);
  }
  /** Limita de apeluri sau de postari. Se reincearca mai tarziu. */
  get isRateLimit() {
    return [4, 17, 32, 341, 368, 613, 80001, 80002, 80006].includes(this.code ?? -1) || this.subcode === 2207042;
  }
  /** Eroare temporara pe partea Meta. */
  get isTransient() {
    return this.status >= 500 || this.code === 1 || this.code === 2 || this.code === -1;
  }
}

type Params = Record<string, string | number | boolean | null | undefined>;

function toForm(params: Params) {
  const f = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) f.set(k, String(v));
  return f;
}

async function parse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (!res.ok) throw new MetaError(`Meta a raspuns ${res.status}: ${text.slice(0, 200)}`, { status: res.status });
    return text as unknown as T;
  }
  const e = (data as { error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string; fbtrace_id?: string } }).error;
  if (!res.ok || e) {
    const msg = e?.error_user_msg || e?.message || `Meta error ${res.status}`;
    throw new MetaError(msg, { code: e?.code, subcode: e?.error_subcode, status: res.status, fbtraceId: e?.fbtrace_id });
  }
  return data as T;
}

function url(path: string) {
  if (/^https?:\/\//.test(path)) return path;
  const c = metaConfig();
  return `${c.graphUrl}/${c.version}/${path.replace(/^\//, "")}`;
}

export async function graphGet<T = Record<string, unknown>>(path: string, params: Params, token?: string, signal?: AbortSignal) {
  const u = new URL(url(path));
  for (const [k, v] of toForm(params)) u.searchParams.set(k, v);
  const res = await fetch(u, { headers: token ? { Authorization: `OAuth ${token}` } : undefined, signal });
  return parse<T>(res);
}

export async function graphPost<T = Record<string, unknown>>(path: string, params: Params, token?: string, signal?: AbortSignal) {
  const res = await fetch(url(path), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...(token ? { Authorization: `OAuth ${token}` } : {}) },
    body: toForm(params),
    signal,
  });
  return parse<T>(res);
}

/** Urca bytes la rupload.facebook.com (Reels FB: video-upload, IG: ig-api-upload). */
export async function ruploadBinary<T = Record<string, unknown>>(
  kind: "video-upload" | "ig-api-upload",
  id: string,
  token: string,
  data: Buffer,
  offset: number,
  signal?: AbortSignal,
) {
  const c = metaConfig();
  const res = await fetch(`${c.ruploadUrl}/${kind}/${c.version}/${id}`, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${token}`,
      offset: String(offset),
      file_size: String(data.length),
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array(data.subarray(offset)),
    signal,
  });
  return parse<T>(res);
}

/** Citeste toate paginile unui rezultat paginat (`data` + `paging.next`). */
export async function graphGetAll<T>(path: string, params: Params, token: string, max = 500) {
  const out: T[] = [];
  let page = await graphGet<{ data: T[]; paging?: { next?: string } }>(path, params, token);
  out.push(...page.data);
  while (page.paging?.next && out.length < max) {
    page = await graphGet<{ data: T[]; paging?: { next?: string } }>(page.paging.next, {}, token);
    out.push(...page.data);
  }
  return out;
}

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Canceled"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new Error("Canceled"));
    }, { once: true });
  });
