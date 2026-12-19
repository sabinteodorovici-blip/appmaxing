import { handle, ok } from "@/server/http";
import { syncMetaStats } from "@/server/meta/stats";

/** Aduce acum cifrele din Meta pentru contul curent (urmaritori, vizualizari, like-uri, comentarii). */
export async function POST() {
  return handle(async () => ok(await syncMetaStats({ maxAgeMs: 5 * 60_000, limit: 80 })));
}
export const maxDuration = 60;
