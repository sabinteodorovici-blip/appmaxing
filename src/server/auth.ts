/**
 * Autentificare (aceeasi pe Vercel, pe un VPS sau pe Mac).
 * - APP_PASSWORD (sau APPMAXING_PASSWORD): parola pentru interfata. Nesetata = fara login (doar local!).
 *   In browser: pagina /login, cookie semnat HMAC valabil 30 de zile.
 *   Pentru scripturi: HTTP Basic (utilizator oricare) cu aceeasi parola.
 * - API_TOKEN / MCP_TOKEN: acces la /api cu "Authorization: Bearer <token>".
 * - MCP_TOKEN: endpoint-ul MCP prin HTTP (/api/mcp).
 * Doar Web Crypto, ca sa mearga si in proxy.ts.
 */
export const SESSION_COOKIE = "am_session";
export const SESSION_DAYS = 30;

/** Fara spatii/enter la capete: copy-paste in Vercel le adauga des. */
function password() {
  return (process.env.APP_PASSWORD || process.env.APPMAXING_PASSWORD || "").trim();
}

export function authEnabled() {
  return !!password();
}
/** Nume pastrat pentru codul serverului MCP. */
export const passwordRequired = authEnabled;

function secret() {
  return `${process.env.APPMAXING_SECRET ?? ""}:${password()}`;
}

function toHex(buf: ArrayBuffer) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(data: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/** Comparatie in timp constant (sa nu se poata ghici caracter cu caracter). */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSessionValue() {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  return `${exp}.${await hmac(`session:${exp}`)}`;
}

export async function verifySessionValue(value: string | undefined | null) {
  if (!value) return false;
  const [expStr, sig] = value.split(".");
  const exp = Number(expStr);
  if (!exp || exp < Date.now() || !sig) return false;
  return safeEqual(sig, await hmac(`session:${exp}`));
}

export function checkPassword(input: string) {
  const pw = password();
  return !!pw && safeEqual(input.trim(), pw);
}

/** Bearer <token> in header (sau ?token= pentru clientii MCP care nu pot pune header). */
export function checkBearer(req: Request, token: string | undefined) {
  if (!token) return false;
  const h = req.headers.get("authorization") ?? "";
  if (h.startsWith("Bearer ") && safeEqual(h.slice(7).trim(), token)) return true;
  const q = new URL(req.url).searchParams.get("token");
  return !!q && safeEqual(q, token);
}

function readCookie(req: Request, name: string) {
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Cererea are voie? Cookie de sesiune, HTTP Basic cu parola, sau token API. */
export async function isAuthorized(req: Request) {
  if (!authEnabled()) return true;
  if (await verifySessionValue(readCookie(req, SESSION_COOKIE))) return true;
  const h = req.headers.get("authorization") ?? "";
  if (h.startsWith("Basic ")) {
    const decoded = atob(h.slice(6));
    if (checkPassword(decoded.slice(decoded.indexOf(":") + 1))) return true;
  }
  return checkBearer(req, process.env.API_TOKEN) || checkBearer(req, process.env.MCP_TOKEN);
}

export function unauthorized() {
  return Response.json({ error: "Neautentificat" }, { status: 401 });
}
