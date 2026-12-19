import { handle, ok } from "@/server/http";
import { duplicateTemplate } from "@/server/services/templates";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => ok(duplicateTemplate((await params).id), { status: 201 }));
}
