import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { SESSION_COOKIE, createSessionValue, sessionCookieOptions } from "@/server/auth";
import { signup } from "@/server/services/users";

const recent = new Map<string, number[]>();

/** POST { name, email, password, setupCode? } -> creeaza contul si intra in el. */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const now = Date.now();
  const list = (recent.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (list.length >= 10) return NextResponse.json({ error: "Too many sign ups from this network. Try again later." }, { status: 429 });
  try {
    const user = await signup(await req.json().catch(() => ({})));
    recent.set(ip, [...list, now]);
    const res = NextResponse.json({ ok: true, role: user.role });
    res.cookies.set(SESSION_COOKIE, await createSessionValue(user.id), sessionCookieOptions());
    return res;
  } catch (e) {
    const msg = e instanceof ZodError ? e.issues.map((i) => i.message).join(". ") : (e as Error).message;
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
