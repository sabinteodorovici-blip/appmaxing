import { handle, ok, body } from "@/server/http";
import { createClient, listClients } from "@/server/services/clients";

export async function GET() {
  return handle(async () => ok(await listClients()));
}
export async function POST(req: Request) {
  return handle(async () => ok(await createClient(await body(req)), { status: 201 }));
}
