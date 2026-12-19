import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, authEnabled, checkBearer, verifySessionValue } from "@/server/auth";

/** Rute care raman publice (login, callback-uri si webhook-uri cu verificare proprie). */
const PUBLIC = [/^\/login$/, /^\/api\/auth\//, /^\/api\/webhooks\//, /^\/api\/public\//, /^\/api\/cron\//];

export async function proxy(req: NextRequest) {
  if (!authEnabled()) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  if (await verifySessionValue(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    if (checkBearer(req.headers.get("authorization"))) return NextResponse.next();
    return NextResponse.json({ error: "Neautentificat" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Totul in afara de fisierele statice ale Next.js si fonturi/iconite publice.
  matcher: ["/((?!_next/static|_next/image|fonts/|icon.svg|favicon.ico).*)"],
};
