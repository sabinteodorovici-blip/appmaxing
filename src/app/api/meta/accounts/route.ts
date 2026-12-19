import { handle, ok, body } from "@/server/http";
import { connectWithToken, listAccounts, publicAccount } from "@/server/meta/accounts";

export async function GET() {
  return handle(async () => ok(await listAccounts()));
}

/** Conectare manuala: { token, label? }. Token de utilizator din Graph API Explorer; se schimba automat in token lung. */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<{ token?: string; label?: string }>(req);
    if (!b.token?.trim()) throw new Error("Lipseste token-ul");
    const { account, sync } = await connectWithToken(b.token, { label: b.label?.trim() || null, exchange: true });
    return ok({ account: publicAccount(account), sync }, { status: 201 });
  });
}
