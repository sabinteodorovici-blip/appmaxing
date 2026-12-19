import { handle, ok, err } from "@/server/http";
import { streamRequestToTemp } from "@/server/upload";
import { importLogo, listAssets } from "@/server/services/assets";

export async function GET() {
  return handle(() => ok(listAssets("logo")));
}

/** PUT /api/assets?filename=logo.png  (corp = imaginea) */
export async function PUT(req: Request) {
  return handle(async () => {
    const filename = new URL(req.url).searchParams.get("filename");
    if (!filename) return err("Lipseste filename");
    const tmp = await streamRequestToTemp(req, filename);
    return ok(await importLogo(tmp, filename), { status: 201 });
  });
}
