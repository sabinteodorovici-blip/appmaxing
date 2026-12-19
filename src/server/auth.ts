/**
 * Protectie simpla cu parola pentru site-ul public (Vercel).
 * - APP_PASSWORD nesetat: fara login (ca in faza 1, pe Mac).
 * - APP_PASSWORD setat: cookie semnat HMAC, valabil 30 de zile.
 * - API_TOKEN: acces la /api/* cu "Authorization: Bearer <token>" (serverul MCP, scripturi).
 * Merge si in proxy.ts (Web Crypto), fara module Node.
 */
export const SESSION_COOKIE = "am_session";
export const SESSION_DAYS = 30;

/** APP_PASSWORD (sau APPMAXING_PASSWORD, acelasi lucru). */
function password() {
  return process.env.APP_PASSWORD ?? process.env.APPMAXING_PASSWORD ?? "";
}

export function authEnabled() {
  return !!password();
}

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
  return !!pw && safeEqual(input, pw);
}

export function checkBearer(header: string | null) {
  const token = process.env.API_TOKEN;
  if (!token || !header?.startsWith("Bearer ")) return false;
  return safeEqual(header.slice(7).trim(), token);
}
