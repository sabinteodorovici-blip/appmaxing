/**
 * Autentificare cu conturi (aceeasi pe Vercel, pe un VPS sau pe Mac). Doar Web Crypto, ca sa mearga si in proxy.ts.
 *
 * - Fiecare client isi face cont (email + parola) pe /signup. Primul cont creat e admin.
 *   Daca APP_PASSWORD e setat, primul cont cere parola aceea ca "setup code" (sa nu-l ia altcineva inaintea ta).
 * - Sesiune: cookie semnat HMAC cu id-ul contului, valabil 30 de zile.
 * - Pentru scripturi si Claude: "Authorization: Bearer <API_TOKEN|MCP_TOKEN>" sau HTTP Basic cu APP_PASSWORD
 *   lucreaza ca adminul.
 */
export const SESSION_COOKIE = "am_session";
export const SESSION_DAYS = 30;
/** Marcaj pentru cereri cu token / parola globala: se rezolva la contul adminului. */
export const ADMIN_SENTINEL = "__admin__";

/** Fara spatii/enter la capete: copy-paste in Vercel le adauga des. */
export function appPassword() {
  return (process.env.APP_PASSWORD || process.env.APPMAXING_PASSWORD || "").trim();
}

/** Login-ul e mereu pornit (conturi). Pastrat pentru codul serverului MCP. */
export function authEnabled() {
  return true;
}
export const passwordRequired = authEnabled;

function secret() {
  const s = process.env.APPMAXING_SECRET ?? "";
  return `${s}:${s ? "" : appPassword() || "appmaxing-local-dev"}`;
}

function toHex(buf: ArrayBuffer) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(data: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/** Semnatura HMAC pentru alte cookie-uri semnate (ex. deblocarea paginilor ascunse). */
export const signValue = hmac;

/** Comparatie in timp constant (sa nu se poata ghici caracter cu caracter). */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSessionValue(uid: string) {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  return `${uid}.${exp}.${await hmac(`session:${uid}:${exp}`)}`;
}

/** Id-ul contului din cookie, sau null. */
export async function verifySessionValue(value: string | undefined | null): Promise<string | null> {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [uid, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!uid || !exp || exp < Date.now() || !sig) return null;
  return safeEqual(sig, await hmac(`session:${uid}:${exp}`)) ? uid : null;
}

export function checkAppPassword(input: string) {
  const pw = appPassword();
  return !!pw && safeEqual(input.trim(), pw);
}

function bearerOk(authorization: string, url: string | null, token: string | undefined) {
  if (!token) return false;
  if (authorization.startsWith("Bearer ") && safeEqual(authorization.slice(7).trim(), token)) return true;
  if (!url) return false;
  const q = new URL(url, "http://x").searchParams.get("token");
  return !!q && safeEqual(q, token);
}

/** Bearer <token> in header (sau ?token= pentru clientii MCP care nu pot pune header). */
export function checkBearer(req: Request, token: string | undefined) {
  return bearerOk(req.headers.get("authorization") ?? "", req.url, token);
}

export function readCookie(cookieHeader: string, name: string) {
  const m = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

type HeaderBag = { get(name: string): string | null };

/**
 * Cine face cererea: id-ul contului, ADMIN_SENTINEL (token API / MCP / parola globala) sau null.
 * Nu atinge baza de date (merge si in proxy).
 */
export async function resolveRequestUser(h: HeaderBag, url: string | null = null): Promise<string | null> {
  const uid = await verifySessionValue(readCookie(h.get("cookie") ?? "", SESSION_COOKIE));
  if (uid) return uid;
  const auth = h.get("authorization") ?? "";
  if (auth.startsWith("Basic ")) {
    try {
      const decoded = atob(auth.slice(6));
      if (checkAppPassword(decoded.slice(decoded.indexOf(":") + 1))) return ADMIN_SENTINEL;
    } catch {
      /* header invalid */
    }
  }
  if (bearerOk(auth, url, process.env.API_TOKEN) || bearerOk(auth, url, process.env.MCP_TOKEN)) return ADMIN_SENTINEL;
  return null;
}

/** Cererea are voie? (cookie de sesiune, HTTP Basic cu parola globala sau token API) */
export async function isAuthorized(req: Request) {
  return !!(await resolveRequestUser(req.headers, req.url));
}

export function unauthorized() {
  return Response.json({ error: "Not signed in" }, { status: 401 });
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  };
}
