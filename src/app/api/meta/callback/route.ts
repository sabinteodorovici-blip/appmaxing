import { NextResponse, type NextRequest } from "next/server";
import { connectWithToken, exchangeCode } from "@/server/meta/accounts";
import { connectInstagramWithCode } from "@/server/meta/instagram-login";
import { config } from "@/server/config";

/** Meta redirectioneaza aici dupa login-ul cu Facebook sau Instagram (Valid OAuth Redirect URI in app-ul Meta). */
export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams;
  const backRaw = decodeURIComponent(req.cookies.get("meta_oauth_back")?.value ?? "") || "/connections";
  const backPath = backRaw.startsWith("/") && !backRaw.startsWith("//") ? backRaw : "/connections";
  const back = (params: Record<string, string>) => {
    const sep = backPath.includes("?") ? "&" : "?";
    const res = NextResponse.redirect(`${config.appUrl}${backPath}${sep}${new URLSearchParams(params)}`);
    for (const name of ["meta_oauth_state", "meta_oauth_provider", "meta_oauth_label", "meta_oauth_ws", "meta_oauth_back"]) res.cookies.delete({ name, path: "/api/meta" });
    return res;
  };
  if (q.get("error")) return back({ error: q.get("error_description") ?? q.get("error_reason") ?? "Login canceled" });
  const state = req.cookies.get("meta_oauth_state")?.value;
  if (!state || state !== q.get("state")) return back({ error: "The login session expired or doesn't match. Try again." });
  const code = q.get("code");
  if (!code) return back({ error: "Meta did not send the authorization code" });
  try {
    const label = decodeURIComponent(req.cookies.get("meta_oauth_label")?.value ?? "") || null;
    const workspaceId = req.cookies.get("meta_oauth_ws")?.value || null;
    if (req.cookies.get("meta_oauth_provider")?.value === "instagram") {
      const r = await connectInstagramWithCode(code, { label, workspaceId });
      return back({ ok: r.names.join(", "), fb: "0", ig: String(r.sync.instagram), created: String(r.sync.created), linked: String(r.sync.linked), fresh: r.sync.pageIds.slice(0, 40).join(",") });
    }
    const { token, expiresAt } = await exchangeCode(code);
    const { account, sync } = await connectWithToken(token, { label, expiresAt, workspaceId });
    return back({
      ok: account.name,
      fb: String(sync.facebook),
      ig: String(sync.instagram),
      created: String(sync.created),
      linked: String(sync.linked),
      fresh: sync.pageIds.slice(0, 40).join(","),
    });
  } catch (e) {
    console.error(e);
    return back({ error: (e as Error).message });
  }
}
