import { handle, ok } from "@/server/http";
import { syncAccount } from "@/server/meta/accounts";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => ok(await syncAccount((await params).id)));
}
