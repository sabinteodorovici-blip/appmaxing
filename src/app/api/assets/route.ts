import { handle, ok, err } from "@/server/http";
import { isAuthorized, unauthorized } from "@/server/auth";
import { streamRequestToTemp } from "@/server/upload";
import { importLogo, importSound, listAssets } from "@/server/services/assets";
import { assertAdmin } from "@/server/services/ai-influencer";

export async function GET(req: Request) {
  if (!(await isAuthorized(req))) return unauthorized();
  return handle(() => ok(listAssets("logo")));
}

/** PUT /api/assets?filename=logo.png (corp = fisierul); kind=sound|voice pentru sunetele AI Influencer, doar admin. */
export async function PUT(req: Request) {
  if (!(await isAuthorized(req))) return unauthorized();
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const filename = q.get("filename");
    if (!filename) return err("filename is missing");
    const kind = q.get("kind");
    if (kind === "sound" || kind === "voice") {
      await assertAdmin();
      return ok(await importSound(await streamRequestToTemp(req, filename), filename, kind), { status: 201 });
    }
    const tmp = await streamRequestToTemp(req, filename);
    return ok(await importLogo(tmp, filename), { status: 201 });
  });
}
