import { ok } from "@/server/http";
import { config } from "@/server/config";

/** Ce trebuie sa stie interfata despre mediul in care ruleaza (fara secrete). */
export async function GET() {
  return ok({ uploadMode: config.storageDriver === "s3" ? "direct" : "proxy", maxUploadMb: Number(process.env.MAX_UPLOAD_MB ?? 50) });
}
