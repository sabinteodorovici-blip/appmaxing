import { z } from "zod";
import { fromStorageRel } from "../config";
import { getRender } from "../services/renders";
import { getPage } from "../services/pages";
import { publishToMeta } from "./publisher";

const input = z.object({
  renderId: z.string(),
  pageId: z.string().nullish(),
  caption: z.string().max(2200).default(""),
  firstComment: z.string().max(2200).nullish(),
  draft: z.boolean().default(false),
});

export async function testPublish(raw: unknown) {
  const d = input.parse(raw);
  const render = await getRender(d.renderId);
  if (!render) throw new Error("Render not found");
  if (render.status !== "done" || !render.outputPath) throw new Error("The render isn't finished");
  const pageId = d.pageId ?? render.pageId;
  if (!pageId) throw new Error("Choose the Page to publish to (the master render has no Page)");
  const page = await getPage(pageId);
  if (!page) throw new Error("Page not found");
  const logs: string[] = [];
  const res = await publishToMeta(
    {
      targetId: `test_${render.id}`,
      postId: `test_${render.id}`,
      page,
      videoFile: fromStorageRel(render.outputPath),
      thumbFile: render.thumbPath ? fromStorageRel(render.thumbPath) : null,
      caption: d.caption,
      firstComment: d.firstComment ?? null,
      title: "",
      signal: AbortSignal.timeout(20 * 60_000),
    },
    { draft: d.draft && page.platform === "facebook", log: (m) => logs.push(m) },
  );
  return { ...res, page: page.name, platform: page.platform, draft: d.draft && page.platform === "facebook", logs };
}
