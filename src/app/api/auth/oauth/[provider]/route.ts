import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeUrl, isProvider, providerConfigured } from "@/server/oauth/providers";
import { OAUTH_COOKIE, authErrorRedirect, safeNext } from "@/server/oauth/flow";

/** GET /api/auth/oauth/google|facebook?next=/&from=signup -> trimite la ecranul de login al providerului. */
export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const url = new URL(req.url);
  const from = url.searchParams.get("from") === "signup" ? "signup" : "login";
  const next = safeNext(url.searchParams.get("next"));
  if (!isProvider(provider)) return authErrorRedirect(req, from, "Unknown sign in method.");
  if (!providerConfigured(provider)) {
    return authErrorRedirect(req, from, `${provider === "google" ? "Google" : "Facebook"} sign in isn't set up yet. Use email for now.`);
  }
  const state = crypto.randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authorizeUrl(provider, state));
  res.cookies.set(OAUTH_COOKIE, JSON.stringify({ state, provider, next, from }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
