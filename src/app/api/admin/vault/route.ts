import { NextResponse } from "next/server";
import { z } from "zod";
import { handle, body, err } from "@/server/http";
import { requireAdmin } from "@/server/services/users";
import { checkVaultPassword, createVaultValue, vaultConfigured, VAULT_COOKIE, VAULT_HOURS } from "@/server/vault";

// Limita simpla de incercari gresite (per cont, in memoria procesului).
const fails = new Map<string, { n: number; until: number }>();

/** POST /api/admin/vault { password } -> deblocheaza paginile ascunse pentru 12 ore (doar admin). */
export async function POST(req: Request) {
  return handle(async () => {
    const u = await requireAdmin();
    if (!vaultConfigured()) return err("Set ADMIN_VAULT_PASSWORD in the server environment first.", 400);
    const f = fails.get(u.id);
    if (f && f.n >= 5 && f.until > Date.now()) return err("Too many wrong attempts. Try again in 10 minutes.", 429);
    const { password } = z.object({ password: z.string().min(1).max(200) }).parse(await body(req));
    if (!checkVaultPassword(password)) {
      const cur = f && f.until > Date.now() ? f : { n: 0, until: 0 };
      fails.set(u.id, { n: cur.n + 1, until: Date.now() + 10 * 60_000 });
      return err("Wrong password", 403);
    }
    fails.delete(u.id);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(VAULT_COOKIE, await createVaultValue(u.id), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: VAULT_HOURS * 3600,
    });
    return res;
  });
}

/** DELETE /api/admin/vault -> incuie din nou. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete({ name: VAULT_COOKIE, path: "/" });
  return res;
}
