import { inArray, and } from "drizzle-orm";
import { handle, ok } from "@/server/http";
import { activeJobs, recentJobs } from "@/server/jobs/queue";
import { workerStatus } from "@/server/jobs/heartbeat";
import { getDb, schema } from "@/server/db/client";
import { ownedBy, currentUid } from "@/server/scope";

type JobRow = Awaited<ReturnType<typeof activeJobs>>[number];

/** Doar joburile contului curent (refId = video, randare sau programare). */
async function onlyMine(list: JobRow[]) {
  if ((await currentUid()) === null) return list;
  const ids = [...new Set(list.map((j) => j.refId).filter((x): x is string => !!x))];
  if (!ids.length) return [];
  const db = getDb();
  const mine = new Set<string>();
  for (const t of [schema.videos, schema.renders, schema.postTargets]) {
    const rows = await db.select({ id: t.id }).from(t).where(and(inArray(t.id, ids), await ownedBy(t.ownerId)));
    rows.forEach((r) => mine.add(r.id));
  }
  return list.filter((j) => j.refId && mine.has(j.refId));
}

/** GET /api/jobs            -> joburile active
 *  GET /api/jobs?all=1      -> ultimele 100
 *  GET /api/jobs?worker=1   -> { jobs, worker } (indicatorul din header) */
export async function GET(req: Request) {
  return handle(async () => {
    const p = new URL(req.url).searchParams;
    if (p.get("worker")) {
      const [jobs, worker] = await Promise.all([activeJobs(), workerStatus()]);
      return ok({ jobs: await onlyMine(jobs), worker });
    }
    return ok(await onlyMine(p.get("all") ? await recentJobs(100) : await activeJobs()));
  });
}
