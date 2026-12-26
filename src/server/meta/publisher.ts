import { pageToken, markPageToken } from "./accounts";
import { MetaError } from "./graph";
import { instagramQuota, publishFacebookReel, publishInstagramReel } from "./reels";
import { PublishError, type Publisher, type PublishRequest, type PublishResult } from "../publish/types";
import type { Page } from "../services/pages";

const HOUR = 3600_000;

/** Traduce erorile Meta in PublishError, ca scheduler-ul sa stie daca reincearca. */
export async function toPublishError(e: unknown, page: Page): Promise<Error> {
  if (e instanceof PublishError) return e;
  if (!(e instanceof MetaError)) {
    const msg = (e as Error)?.message ?? String(e);
    if (msg === "Canceled") return e as Error;
    // fetch failed, ECONNRESET etc.: retea cazuta inainte de publicare
    return new PublishError(`Network error talking to Meta: ${msg}`, { retryable: true, retryAfterMs: 5 * 60_000 });
  }
  if (e.ambiguous) {
    return new PublishError(`${e.message} Not retrying automatically to avoid a duplicate post; check ${page.name}.`, { retryable: false });
  }
  if (e.isAuth) {
    await markPageToken(page.id, "invalid");
    return new PublishError(`Invalid Meta token for ${page.name}. Reconnect the account in Connections. (${e.message})`, { retryable: false });
  }
  if (e.isRateLimit) {
    return new PublishError(`Meta rate limit reached for ${page.name}: ${e.message}`, { retryable: true, retryAfterMs: 2 * HOUR });
  }
  if (e.isTransient) {
    return new PublishError(`Meta temporarily unavailable: ${e.message}`, { retryable: true, retryAfterMs: 10 * 60_000 });
  }
  if (e.isPermission) {
    await markPageToken(page.id, "no_permission");
    return new PublishError(`Missing a permission for ${page.name}: ${e.message}. Reconnect the account and grant all permissions.`, { retryable: false });
  }
  return new PublishError(`Meta: ${e.message}${e.code ? ` (code ${e.code})` : ""}`, { retryable: false });
}

export function isMetaConnected(page: Page) {
  return (page.platform === "facebook" || page.platform === "instagram") && !!page.externalId && !!page.accessTokenEnc && page.tokenStatus === "ok";
}

export type MetaPublishOptions = { draft?: boolean; log?: (m: string) => void };

export async function publishToMeta(req: PublishRequest, opts: MetaPublishOptions = {}): Promise<PublishResult> {
  const { page, signal } = req;
  if (!isMetaConnected(page)) {
    const why =
      page.tokenStatus === "invalid" ? "the token expired" :
      page.tokenStatus === "no_permission" ? "the account can't post to it" :
      page.tokenStatus === "missing" ? "the connected account lost access to it" : "not connected";
    throw new PublishError(`${page.name}: ${why}. Go to Connections and reconnect the account.`, { retryable: false });
  }
  let token: string;
  try {
    token = pageToken(page);
  } catch (e) {
    throw new PublishError(`${page.name}: ${(e as Error).message}`, { retryable: false });
  }
  try {
    const base = { token, videoFile: req.videoFile, caption: req.caption, title: req.title, firstComment: req.firstComment, requireAiLabel: page.aiInfluencer, signal, log: opts.log };
    if (page.platform === "facebook") {
      return await publishFacebookReel(page.externalId!, { ...base, state: opts.draft ? "DRAFT" : "PUBLISHED" });
    }
    const quota = await instagramQuota(page.externalId!, token, signal);
    if (quota && quota.used >= quota.total) {
      throw new PublishError(`${page.name} hit the Instagram limit of ${quota.total} API posts in 24h.`, { retryable: true, retryAfterMs: 3 * HOUR });
    }
    return await publishInstagramReel(page.externalId!, base);
  } catch (e) {
    throw await toPublishError(e, page);
  }
}

export const metaPublisher: Publisher = {
  id: "meta",
  platforms: ["facebook", "instagram"],
  canPublish: isMetaConnected,
  publish: (req) => publishToMeta(req),
};
