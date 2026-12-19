import { handle, ok, body } from "@/server/http";
import { createTemplate, getDefaultTemplate, listTemplates } from "@/server/services/templates";

export async function GET() {
  return handle(() => ok(listTemplates()));
}

/** POST { name, spec? }  fara spec = copie dupa template-ul implicit */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<{ name?: string; spec?: unknown }>(req);
    return ok(createTemplate(b.name?.trim() || "New template", b.spec ?? (await getDefaultTemplate()).spec), { status: 201 });
  });
}
