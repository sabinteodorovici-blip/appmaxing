import { handle, ok, body } from "@/server/http";
import { isAuthorized, unauthorized } from "@/server/auth";
import { completeDirectUpload, prepareDirectUpload } from "@/server/services/videos";

/**
 * Upload direct in bucket (cand storage-ul e in cloud).
 * POST { filename, sha256, size, contentType }  -> { duplicate, video } sau { id, key, url, contentType }
 * Browserul face apoi PUT pe `url` cu fisierul, si la final PATCH aici.
 */
export async function POST(req: Request) {
  if (!(await isAuthorized(req))) return unauthorized();
  return handle(async () => ok(await prepareDirectUpload(await body(req))));
}

/** PATCH { id, key, filename, sha256, productId?, source?, tags? } -> { video, duplicate } */
export async function PATCH(req: Request) {
  if (!(await isAuthorized(req))) return unauthorized();
  return handle(async () => {
    const r = await completeDirectUpload(await body(req));
    return ok(r, { status: r.duplicate ? 200 : 201 });
  });
}
