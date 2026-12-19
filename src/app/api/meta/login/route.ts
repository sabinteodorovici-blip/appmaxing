import { NextResponse } from "next/server";
import { loginUrl, newOAuthState } from "@/server/meta/accounts";
import { config } from "@/server/config";

/** Porneste login-ul Facebook. ?label=Mama (optional) eticheteaza contul, ex. pentru testeri. */
export async function GET(req: Request) {
  const label = new URL(req.url).searchParams.get("label")?.slice(0, 60) ?? "";
  try {
    const state = newOAuthState();
    const res = NextResponse.redirect(loginUrl(state));
    const opts = { httpOnly: true, sameSite: "lax" as const, path: "/api/meta", maxAge: 600, secure: config.appUrl.startsWith("https://") };
    res.cookies.set("meta_oauth_state", state, opts);
    res.cookies.set("meta_oauth_label", encodeURIComponent(label), opts);
    return res;
  } catch (e) {
    return NextResponse.redirect(`${config.appUrl}/connections?error=${encodeURIComponent((e as Error).message)}`);
  }
}
