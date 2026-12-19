import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

/** Diagnostic (doar dupa login): raspunde baza de date si in cat timp. */
export async function GET() {
  const t0 = Date.now();
  try {
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout 20s")), 20_000));
    await Promise.race([getDb().execute(sql`select 1`), timeout]);
    return Response.json({ ok: true, ms: Date.now() - t0, mode: process.env.DB_RUNTIME ?? "pooler", region: process.env.VERCEL_REGION ?? null });
  } catch (e) {
    const err = e as Error & { cause?: Error & { code?: string }; code?: string };
    return Response.json(
      { ok: false, ms: Date.now() - t0, mode: process.env.DB_RUNTIME ?? "pooler", error: err.cause?.message ?? err.message, code: err.cause?.code ?? err.code ?? null },
      { status: 503 },
    );
  }
}
