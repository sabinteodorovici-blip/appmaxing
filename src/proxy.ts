import { NextResponse, type NextRequest } from "next/server";
import { isAuthorized } from "@/server/auth";

/** Rute publice (login, webhook-uri si callback-uri cu verificare proprie). */
const PUBLIC = [/^\/login$/, /^\/signup$/, /^\/welcome$/, /^\/privacy$/, /^\/terms$/, /^\/api\/auth\//, /^\/api\/webhooks\//, /^\/api\/public\//, /^\/api\/cron\//];

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  if (await isAuthorized(req)) return NextResponse.next();
  // Vizitatorii nelogati vad landing page-ul pe adresa principala.
  if (pathname === "/") return NextResponse.rewrite(new URL("/welcome", req.url));
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Upload-urile si /api/mcp sunt excluse: proxy-ul ar tine corpul cererii in memorie (limita 10 MB),
  // asa ca acele rute isi verifica singure accesul (isAuthorized / MCP_TOKEN).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|fonts/|api/mcp|api/videos/upload|api/assets).*)"],
};
