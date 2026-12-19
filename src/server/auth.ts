import { timingSafeEqual } from "node:crypto";

/**
 * Autentificare simpla pentru cand aplicatia ruleaza pe server.
 * - APPMAXING_PASSWORD: parola pentru interfata si API (HTTP Basic, utilizator oricare).
 * - MCP_TOKEN: token pentru endpoint-ul MCP (/api/mcp), trimis ca "Authorization: Bearer <token>".
 * Local, fara variabile setate, totul ramane deschis (doar pe localhost).
 */

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function passwordRequired() {
  return !!process.env.APPMAXING_PASSWORD;
}

export function checkBasicAuth(req: Request) {
  const pass = process.env.APPMAXING_PASSWORD;
  if (!pass) return true;
  const h = req.headers.get("authorization") ?? "";
  if (h.startsWith("Basic ")) {
    const decoded = Buffer.from(h.slice(6), "base64").toString("utf8");
    const pw = decoded.slice(decoded.indexOf(":") + 1);
    if (safeEqual(pw, pass)) return true;
  }
  // Acelasi token MCP e acceptat si pentru API (util pentru scripturi).
  return checkBearer(req, process.env.MCP_TOKEN);
}

export function checkBearer(req: Request, token: string | undefined) {
  if (!token) return false;
  const h = req.headers.get("authorization") ?? "";
  if (h.startsWith("Bearer ") && safeEqual(h.slice(7).trim(), token)) return true;
  const q = new URL(req.url).searchParams.get("token");
  return !!q && safeEqual(q, token);
}

export function unauthorized() {
  return new Response("Autentificare necesara", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="AppMaxing", charset="UTF-8"' },
  });
}
