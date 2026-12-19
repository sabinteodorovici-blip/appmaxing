import { z } from "zod";
import { handle, ok, body } from "@/server/http";
import { assignVideosToProduct, tagVideos } from "@/server/services/products";
import { deleteVideo } from "@/server/services/videos";

const bulkInput = z.object({
  videoIds: z.array(z.string()).min(1).max(500),
  productId: z.string().nullable().optional(), // undefined = nu schimba produsul
  addTags: z.array(z.string()).max(30).optional(),
  removeTags: z.array(z.string()).max(30).optional(),
  delete: z.boolean().optional(),
});

/** POST /api/videos/bulk  { videoIds, productId?, addTags?, removeTags?, delete? } */
export async function POST(req: Request) {
  return handle(async () => {
    const b = bulkInput.parse(await body(req));
    if (b.delete) {
      b.videoIds.forEach(deleteVideo);
      return ok({ deleted: b.videoIds.length });
    }
    const moved = b.productId !== undefined ? await assignVideosToProduct(b.videoIds, b.productId) : 0;
    const tagged = b.addTags || b.removeTags ? await tagVideos(b.videoIds, b.addTags, b.removeTags) : 0;
    return ok({ moved, tagged });
  });
}
