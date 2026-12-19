import { handle, ok, body } from "@/server/http";
import { previewPost, type PostInput } from "@/server/services/posts";

export async function POST(req: Request) {
  return handle(async () => ok(previewPost(await body<PostInput>(req))));
}
