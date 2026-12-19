import { handle, ok } from "@/server/http";
import { checkAccount } from "@/server/meta/accounts";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => ok(await checkAccount((await params).id)));
}
