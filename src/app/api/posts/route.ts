import { handle, ok, body } from "@/server/http";
import { createPost, listPosts, type PostInput } from "@/server/services/posts";

export async function GET(req: Request) {
  return handle(() => {
    const u = new URL(req.url).searchParams;
    const num = (k: string) => (u.get(k) ? Number(u.get(k)) : undefined);
    return ok(listPosts({ status: u.get("status") ?? undefined, pageId: u.get("pageId") ?? undefined, from: num("from"), to: num("to"), limit: num("limit") }));
  });
}
export async function POST(req: Request) {
  return handle(async () => ok(createPost(await body<PostInput>(req)), { status: 201 }));
}
