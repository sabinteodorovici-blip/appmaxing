import { handle, ok, err } from "@/server/http";
import { isAuthorized, unauthorized } from "@/server/auth";
import { streamRequestToTemp } from "@/server/upload";
import { importVideoFile } from "@/server/services/videos";

/** PUT /api/videos/upload?filename=x.mp4&productId=...&source=upload  (corp = fisierul brut) */
export async function PUT(req: Request) {
  if (!(await isAuthorized(req))) return unauthorized();
  return handle(async () => {
    const u = new URL(req.url);
    const filename = u.searchParams.get("filename");
    if (!filename) return err("filename is missing");
    const tmp = await streamRequestToTemp(req, filename);
    const r = await importVideoFile({
      tmpPath: tmp,
      filename,
      productId: u.searchParams.get("productId"),
      source: u.searchParams.get("source") ?? "upload",
      tags: u.searchParams.getAll("tag"),
    });
    return ok(r, { status: r.duplicate ? 200 : 201 });
  });
}
