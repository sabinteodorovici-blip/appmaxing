import { timingSafeEqual } from "node:crypto";
import { runAs } from "@/server/scope";
import { cronSecret, runAlerts } from "@/server/services/alerts";

/** Chemata la 10 minute de pg_cron din Supabase (vezi src/server/db/cron.ts), cu secretul din tabela settings. */
export async function POST(req: Request) {
  const secret = await cronSecret();
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) return Response.json({ error: "Not allowed" }, { status: 401 });
  try {
    return Response.json(await runAs(null, () => runAlerts()));
  } catch (e) {
    console.error("[alerts]", (e as Error).message);
    return Response.json({ error: "Alerts failed" }, { status: 500 });
  }
}
export const maxDuration = 120;
