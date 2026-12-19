import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, createSessionValue, safeEqual, sessionCookieOptions } from "@/server/auth";
import { fetchProfile, isProvider } from "@/server/oauth/providers";
import { OAUTH_COOKIE, authErrorRedirect, safeNext } from "@/server/oauth/flow";
import { socialLogin } from "@/server/services/users";

type Saved = { state?: string; provider?: string; next?: string; from?: "login" | "signup" };

/** Intoarcerea de la Google/Facebook: verifica state, ia profilul, intra in cont (sau il creeaza). */
export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const url = new URL(req.url);
  const jar = await cookies();
  let saved: Saved = {};
  try {
    saved = JSON.parse(jar.get(OAUTH_COOKIE)?.value ?? "{}") as Saved;
  } catch {
    /* cookie stricat */
  }
  const from = saved.from === "signup" ? "signup" : "login";
  const fail = (msg: string) => {
    const res = authErrorRedirect(req, from, msg);
    res.cookies.delete(OAUTH_COOKIE);
    return res;
  };
  if (!isProvider(provider) || saved.provider !== provider) return fail("Sign in expired. Please try again.");
  if (url.searchParams.get("error")) return fail("Sign in was cancelled.");
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  if (!code || !saved.state || !safeEqual(state, saved.state)) return fail("Sign in expired. Please try again.");
  try {
    const profile = await fetchProfile(provider, code);
    const { user } = await socialLogin(provider, profile);
    const res = NextResponse.redirect(new URL(safeNext(saved.next), url.origin));
    res.cookies.delete(OAUTH_COOKIE);
    res.cookies.set(SESSION_COOKIE, await createSessionValue(user.id), sessionCookieOptions());
    return res;
  } catch (e) {
    console.error(`[oauth:${provider}]`, e);
    const msg = (e as Error).message;
    // Erorile tehnice (token, profil) nu se arata brut utilizatorului.
    return fail(/^(Google|Facebook) (token|profile):/.test(msg) ? "We couldn't finish signing you in. Please try again." : msg);
  }
}
