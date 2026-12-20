import { handle, ok } from "@/server/http";
import { buildDailyReport } from "@/server/services/daily-report";

/**
 * Raportul zilnic (aceleasi date ca unealta MCP daily_report), pentru browser.
 * GET = doar citire (nu muta reperul pentru urmaritori). POST { eligibility } = raportul oficial de la 00:00.
 */
export async function GET() {
  return handle(async () => ok(await buildDailyReport({ saveSnapshot: false })));
}
export async function POST(req: Request) {
  return handle(async () => {
    const b = (await req.json().catch(() => ({}))) as { eligibility?: Array<{ page: string; recommendation: string; monetization?: string }> };
    return ok(await buildDailyReport({ eligibility: Array.isArray(b.eligibility) ? b.eligibility : undefined }));
  });
}
export const maxDuration = 60;
