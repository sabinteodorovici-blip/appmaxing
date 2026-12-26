import { NextResponse } from "next/server";
import { loginUrl, newOAuthState } from "@/server/meta/accounts";
import { instagramLoginUrl } from "@/server/meta/instagram-login";
import { config } from "@/server/config";

/**
 * Porneste login-ul Facebook sau, cu ?provider=instagram, login-ul direct cu Instagram (fara Pagina Facebook).
 * ?label=Mama (optional) eticheteaza contul; ?workspace=<id> pune Paginile noi in acel workspace;
 * ?back=/pages unde revii dupa conectare.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const provider = q.get("provider") === "instagram" ? "instagram" : "facebook";
  const label = q.get("label")?.slice(0, 60) ?? "";
  const workspace = (q.get("workspace") ?? "").replace(/[^\w-]/g, "").slice(0, 40);
  const backRaw = q.get("back") ?? "/connections";
  const back = backRaw.startsWith("/") && !backRaw.startsWith("//") ? backRaw.slice(0, 200) : "/connections";
  try {
    const state = newOAuthState();
    const res = NextResponse.redirect(provider === "instagram" ? instagramLoginUrl(state) : loginUrl(state));
    const opts = { httpOnly: true, sameSite: "lax" as const, path: "/api/meta", maxAge: 600, secure: config.appUrl.startsWith("https://") };
    res.cookies.set("meta_oauth_state", state, opts);
    res.cookies.set("meta_oauth_provider", provider, opts);
    res.cookies.set("meta_oauth_label", encodeURIComponent(label), opts);
    res.cookies.set("meta_oauth_ws", workspace, opts);
    res.cookies.set("meta_oauth_back", encodeURIComponent(back), opts);
    return res;
  } catch (e) {
    return NextResponse.redirect(`${config.appUrl}${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent((e as Error).message)}`);
  }
}
