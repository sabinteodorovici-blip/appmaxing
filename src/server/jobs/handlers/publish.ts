import { eq } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import * as storage from "../../storage";
import { resolvePublisher, PublishError } from "../../publish";
import { refreshPostStatus } from "../../services/posts";
import type { JobContext } from "./types";

const { postTargets, posts, pages, renders } = schema;

export const MAX_PUBLISH_ATTEMPTS = 4;
const BACKOFF_MIN = [5, 15, 45, 120];

export async function handlePublish({ job, signal }: JobContext) {
  const db = getDb();
  const [t] = await db.select().from(postTargets).where(eq(postTargets.id, job.refId!)).limit(1);
  if (!t || t.status !== "publishing") return;
  const [post] = await db.select().from(posts).where(eq(posts.id, t.postId)).limit(1);
  const [page] = await db.select().from(pages).where(eq(pages.id, t.pageId)).limit(1);
  const [render] = t.renderId ? await db.select().from(renders).where(eq(renders.id, t.renderId)).limit(1) : [];

  const done = async (patch: Partial<typeof postTargets.$inferInsert>) => {
    // Daca a fost anulat intre timp, nu suprascriem.
    const [cur] = await db.select({ s: postTargets.status }).from(postTargets).where(eq(postTargets.id, t.id)).limit(1);
    if (cur?.s !== "publishing") return;
    await db.update(postTargets).set(patch).where(eq(postTargets.id, t.id));
    await refreshPostStatus(t.postId);
  };

  try {
    if (!post || !page) throw new PublishError("The post or the Page was deleted", { retryable: false });
    if (!render?.outputPath) throw new PublishError("The render is missing", { retryable: false });
    const publisher = await (async () => {
      try {
        return await resolvePublisher(page);
      } catch (e) {
        throw new PublishError((e as Error).message, { retryable: false });
      }
    })();
    const res = await publisher.publish({
      targetId: t.id,
      postId: t.postId,
      page,
      // Cu storage in cloud, fisierul se descarca in cache-ul worker-ului (de obicei e deja acolo).
      videoFile: await storage.fetchLocal(render.outputPath),
      thumbFile: render.thumbPath ? await storage.fetchLocal(render.thumbPath).catch(() => null) : null,
      caption: t.caption,
      firstComment: post.firstComment,
      // Titlul postarii e intern (ex. "Produs - Genjutsu v6 (no text)"). Pe Facebook apare public
      // ca titlu de reel si da de gol ca e automat/AI, asa ca nu-l trimitem.
      title: "",
      signal,
    });
    await done({ status: "published", publishedAt: Date.now(), externalId: res.externalId, externalUrl: res.url ?? null, publisher: publisher.id, error: null });
  } catch (e) {
    if (signal.aborted) return;
    const err = e as Error;
    const retryable = e instanceof PublishError ? e.retryable : true;
    if (retryable && t.attempts < MAX_PUBLISH_ATTEMPTS) {
      const wait = (e instanceof PublishError && e.retryAfterMs) || BACKOFF_MIN[Math.min(t.attempts - 1, BACKOFF_MIN.length - 1)] * 60_000;
      await done({ status: "scheduled", scheduledAt: Date.now() + wait, error: `Attempt ${t.attempts} failed: ${err.message}. Retrying automatically.` });
    } else {
      await done({ status: "failed", error: err.message });
    }
  }
}
