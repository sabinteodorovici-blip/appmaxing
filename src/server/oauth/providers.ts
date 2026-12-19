/**
 * Login cu Google / Facebook (OAuth 2.0, fara librarii externe).
 *
 * Google:   GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET (Google Cloud > APIs & Services > Credentials > OAuth client ID, tip "Web application").
 *           Redirect URI: $APP_URL/api/auth/oauth/google/callback
 * Facebook: foloseste app-ul Meta existent (META_APP_ID / META_APP_SECRET) sau FACEBOOK_APP_ID / FACEBOOK_APP_SECRET separat.
 *           Redirect URI: $APP_URL/api/auth/oauth/facebook/callback (Facebook Login > Settings > Valid OAuth Redirect URIs).
 *           FACEBOOK_LOGIN_CONFIG_ID optional: o configuratie Facebook Login for Business doar cu email + public_profile.
 */
export type Provider = "google" | "facebook";
export const PROVIDERS: Provider[] = ["google", "facebook"];

export type OAuthProfile = { id: string; email: string | null; emailVerified: boolean; name: string; avatarUrl: string | null };

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").trim().replace(/\/$/, "");
const env = (...names: string[]) => names.map((n) => (process.env[n] ?? "").trim()).find(Boolean) ?? "";

function cfg(p: Provider) {
  if (p === "google") {
    return { clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET") };
  }
  return { clientId: env("FACEBOOK_APP_ID", "META_APP_ID"), clientSecret: env("FACEBOOK_APP_SECRET", "META_APP_SECRET") };
}

export function isProvider(p: string): p is Provider {
  return (PROVIDERS as string[]).includes(p);
}

export function providerConfigured(p: Provider) {
  const c = cfg(p);
  return Boolean(c.clientId && c.clientSecret);
}

export function redirectUri(p: Provider) {
  return `${appUrl()}/api/auth/oauth/${p}/callback`;
}

const fbVersion = () => process.env.META_GRAPH_VERSION ?? "v26.0";
const fbGraph = () => (process.env.META_GRAPH_URL ?? "https://graph.facebook.com").replace(/\/$/, "");
const fbDialog = () => (process.env.META_DIALOG_URL ?? "https://www.facebook.com").replace(/\/$/, "");

export function authorizeUrl(p: Provider, state: string) {
  const c = cfg(p);
  if (p === "google") {
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.searchParams.set("client_id", c.clientId);
    u.searchParams.set("redirect_uri", redirectUri(p));
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", "openid email profile");
    u.searchParams.set("state", state);
    u.searchParams.set("prompt", "select_account");
    return u.toString();
  }
  const u = new URL(`${fbDialog()}/${fbVersion()}/dialog/oauth`);
  u.searchParams.set("client_id", c.clientId);
  u.searchParams.set("redirect_uri", redirectUri(p));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("state", state);
  const configId = env("FACEBOOK_LOGIN_CONFIG_ID");
  if (configId) u.searchParams.set("config_id", configId);
  else u.searchParams.set("scope", "email,public_profile");
  return u.toString();
}

async function json<T>(res: Response, what: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: unknown; error_description?: string };
  if (!res.ok || data.error) {
    const e = data.error as { message?: string } | string | undefined;
    const msg = data.error_description ?? (typeof e === "string" ? e : e?.message) ?? `HTTP ${res.status}`;
    throw new Error(`${what}: ${msg}`);
  }
  return data;
}

/** code -> profilul utilizatorului (id stabil, email, nume, poza). */
export async function fetchProfile(p: Provider, code: string): Promise<OAuthProfile> {
  const c = cfg(p);
  if (p === "google") {
    const tok = await json<{ access_token: string }>(
      await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ code, client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: redirectUri(p), grant_type: "authorization_code" }),
      }),
      "Google token",
    );
    const me = await json<{ sub: string; email?: string; email_verified?: boolean; name?: string; picture?: string }>(
      await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` } }),
      "Google profile",
    );
    return { id: me.sub, email: me.email?.toLowerCase() ?? null, emailVerified: me.email_verified === true, name: me.name || me.email?.split("@")[0] || "New user", avatarUrl: me.picture ?? null };
  }
  const tu = new URL(`${fbGraph()}/${fbVersion()}/oauth/access_token`);
  tu.search = new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, redirect_uri: redirectUri(p), code }).toString();
  const tok = await json<{ access_token: string }>(await fetch(tu), "Facebook token");
  const mu = new URL(`${fbGraph()}/${fbVersion()}/me`);
  mu.search = new URLSearchParams({ fields: "id,name,email,picture.width(160).height(160)", access_token: tok.access_token }).toString();
  const me = await json<{ id: string; name?: string; email?: string; picture?: { data?: { url?: string } } }>(await fetch(mu), "Facebook profile");
  // Facebook trimite doar emailuri confirmate.
  return { id: me.id, email: me.email?.toLowerCase() ?? null, emailVerified: !!me.email, name: me.name || "New user", avatarUrl: me.picture?.data?.url ?? null };
}
