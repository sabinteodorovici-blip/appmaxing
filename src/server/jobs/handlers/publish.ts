import { eq } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import { fromStorageRel } from "../../config";
import { resolvePublisher, PublishError } from "../../publish";
import { refreshPostStatus } from "../../services/posts";
import type { JobContext } from "./types";

const { postTargets, posts, pages, renders } = schema;

export const MAX_PUBLISH_ATTEMPTS = 4;
const BACKOFF_MIN = [5, 15, 45, 120];

export async function handlePublish({ job, signal }: JobContext) {
  const db = getDb();
  const t = db.select().from(postTargets).where(eq(postTargets.id, job.refId!)).get();
  if (!t || t.status !== "publishing") return;
  const post = db.select().from(posts).where(eq(posts.id, t.postId)).get();
  const page = db.select().from(pages).where(eq(pages.id, t.pageId)).get();
  const render = t.renderId ? db.select().from(renders).where(eq(renders.id, t.renderId)).get() : null;

  const done = (patch: Partial<typeof postTargets.$inferInsert>) => {
    // Daca a fost anulat intre timp, nu suprascriem.
    const cur = db.select({ s: postTargets.status }).from(postTargets).where(eq(postTargets.id, t.id)).get();
    if (cur?.s !== "publishing") return;
    db.update(postTargets).set(patch).where(eq(postTargets.id, t.id)).run();
    refreshPostStatus(t.postId);
  };

  try {
    if (!post || !page) throw new PublishError("Postarea sau Pagina a fost stearsa", { retryable: false });
    if (!render?.outputPath) throw new PublishError("Randarea lipseste", { retryable: false });
    const publisher = (() => {
      try {
        return resolvePublisher(page);
      } catch (e) {
        throw new PublishError((e as Error).message, { retryable: false });
      }
    })();
    const res = await publisher.publish({
      targetId: t.id,
      postId: t.postId,
      page,
      videoFile: fromStorageRel(render.outputPath),
      thumbFile: render.thumbPath ? fromStorageRel(render.thumbPath) : null,
      caption: t.caption,
      firstComment: post.firstComment,
      title: post.title,
      signal,
    });
    done({ status: "published", publishedAt: Date.now(), externalId: res.externalId, externalUrl: res.url ?? null, publisher: publisher.id, error: null });
  } catch (e) {
    if (signal.aborted) return;
    const err = e as Error;
    const retryable = e instanceof PublishError ? e.retryable : true;
    if (retryable && t.attempts < MAX_PUBLISH_ATTEMPTS) {
      const wait = (e instanceof PublishError && e.retryAfterMs) || BACKOFF_MIN[Math.min(t.attempts - 1, BACKOFF_MIN.length - 1)] * 60_000;
      done({ status: "scheduled", scheduledAt: Date.now() + wait, error: `Incercarea ${t.attempts} a esuat: ${err.message}. Reincerc automat.` });
    } else {
      done({ status: "failed", error: err.message });
    }
  }
}
