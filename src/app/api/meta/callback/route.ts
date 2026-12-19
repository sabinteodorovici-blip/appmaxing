import { NextResponse, type NextRequest } from "next/server";
import { connectWithToken, exchangeCode } from "@/server/meta/accounts";
import { config } from "@/server/config";

/** Facebook redirectioneaza aici dupa login (Valid OAuth Redirect URI in app-ul Meta). */
export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams;
  const back = (params: Record<string, string>) => {
    const res = NextResponse.redirect(`${config.appUrl}/connections?${new URLSearchParams(params)}`);
    res.cookies.delete({ name: "meta_oauth_state", path: "/api/meta" });
    res.cookies.delete({ name: "meta_oauth_label", path: "/api/meta" });
    return res;
  };
  if (q.get("error")) return back({ error: q.get("error_description") ?? q.get("error_reason") ?? "Login anulat" });
  const state = req.cookies.get("meta_oauth_state")?.value;
  if (!state || state !== q.get("state")) return back({ error: "Sesiunea de login a expirat sau nu se potriveste. Incearca din nou." });
  const code = q.get("code");
  if (!code) return back({ error: "Facebook nu a trimis codul de autorizare" });
  try {
    const label = decodeURIComponent(req.cookies.get("meta_oauth_label")?.value ?? "") || null;
    const { token, expiresAt } = await exchangeCode(code);
    const { account, sync } = await connectWithToken(token, { label, expiresAt });
    return back({
      ok: account.name,
      fb: String(sync.facebook),
      ig: String(sync.instagram),
      created: String(sync.created),
      linked: String(sync.linked),
    });
  } catch (e) {
    console.error(e);
    return back({ error: (e as Error).message });
  }
}
