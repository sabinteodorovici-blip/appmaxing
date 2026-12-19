import { handle, ok, body } from "@/server/http";
import { createPage, listPages, publicPage } from "@/server/services/pages";

export async function GET() {
  return handle(async () => ok((await listPages()).map(publicPage)));
}
export async function POST(req: Request) {
  return handle(async () => ok(publicPage(await createPage(await body(req))), { status: 201 }));
}
