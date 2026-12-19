import { handle, ok, err } from "@/server/http";
import { isAuthorized, unauthorized } from "@/server/auth";
import { streamRequestToTemp } from "@/server/upload";
import { importLogo, listAssets } from "@/server/services/assets";

export async function GET(req: Request) {
  if (!(await isAuthorized(req))) return unauthorized();
  return handle(() => ok(listAssets("logo")));
}

/** PUT /api/assets?filename=logo.png  (corp = imaginea) */
export async function PUT(req: Request) {
  if (!(await isAuthorized(req))) return unauthorized();
  return handle(async () => {
    const filename = new URL(req.url).searchParams.get("filename");
    if (!filename) return err("filename is missing");
    const tmp = await streamRequestToTemp(req, filename);
    return ok(await importLogo(tmp, filename), { status: 201 });
  });
}
