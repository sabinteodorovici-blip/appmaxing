import { NextResponse } from "next/server";
import { SESSION_COOKIE, createSessionValue, sessionCookieOptions } from "@/server/auth";
import { login } from "@/server/services/users";

const attempts = new Map<string, { n: number; until: number }>();

/** POST { email, password } -> seteaza cookie-ul de sesiune. */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const a = attempts.get(ip);
  if (a && a.until > Date.now()) return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });
  const { email, password } = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  let user;
  try {
    user = await login(email ?? "", password ?? "");
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 403 });
  }
  if (!user) {
    const n = (a?.n ?? 0) + 1;
    attempts.set(ip, { n, until: n >= 5 ? Date.now() + 60_000 : 0 });
    await new Promise((r) => setTimeout(r, 400));
    return NextResponse.json({ error: "Wrong email or password" }, { status: 401 });
  }
  attempts.delete(ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSessionValue(user.id), sessionCookieOptions());
  return res;
}
