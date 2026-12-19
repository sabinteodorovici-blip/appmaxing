import { NextResponse } from "next/server";

export const OAUTH_COOKIE = "am_oauth";

/** Doar cai interne ("/ceva"), ca sa nu poata fi folosit ca redirect deschis. */
export function safeNext(next: string | null | undefined) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

export function authErrorRedirect(req: Request, page: "login" | "signup", message: string) {
  const u = new URL(`/${page}`, req.url);
  u.searchParams.set("error", message);
  return NextResponse.redirect(u);
}
