import { handle, ok, body } from "@/server/http";
import { createPage, listPages, publicPage } from "@/server/services/pages";

export async function GET() {
  return handle(() => ok(listPages().map(publicPage)));
}
export async function POST(req: Request) {
  return handle(async () => ok(publicPage(createPage(await body(req))), { status: 201 }));
}
