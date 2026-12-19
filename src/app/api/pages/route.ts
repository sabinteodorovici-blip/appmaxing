import { handle, ok, body } from "@/server/http";
import { createPage, listPages } from "@/server/services/pages";

export async function GET() {
  return handle(() => ok(listPages()));
}
export async function POST(req: Request) {
  return handle(async () => ok(createPage(await body(req)), { status: 201 }));
}
