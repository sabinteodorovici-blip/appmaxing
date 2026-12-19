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
    if (msg === "Anulat") return e as Error;
    // fetch failed, ECONNRESET etc.: retea cazuta inainte de publicare
    return new PublishError(`Eroare de retea catre Meta: ${msg}`, { retryable: true, retryAfterMs: 5 * 60_000 });
  }
  if (e.ambiguous) {
    return new PublishError(`${e.message} Nu reincerc automat ca sa nu dublez postarea; verifica ${page.name}.`, { retryable: false });
  }
  if (e.isAuth) {
    await markPageToken(page.id, "invalid");
    return new PublishError(`Token Meta invalid pentru ${page.name}. Reconecteaza contul in Conectari. (${e.message})`, { retryable: false });
  }
  if (e.isRateLimit) {
    return new PublishError(`Limita Meta atinsa pentru ${page.name}: ${e.message}`, { retryable: true, retryAfterMs: 2 * HOUR });
  }
  if (e.isTransient) {
    return new PublishError(`Meta temporar indisponibil: ${e.message}`, { retryable: true, retryAfterMs: 10 * 60_000 });
  }
  if (e.isPermission) {
    await markPageToken(page.id, "no_permission");
    return new PublishError(`Lipseste o permisiune pentru ${page.name}: ${e.message}. Reconecteaza contul si bifeaza toate permisiunile.`, { retryable: false });
  }
  return new PublishError(`Meta: ${e.message}${e.code ? ` (cod ${e.code})` : ""}`, { retryable: false });
}

export function isMetaConnected(page: Page) {
  return (page.platform === "facebook" || page.platform === "instagram") && !!page.externalId && !!page.accessTokenEnc && page.tokenStatus === "ok";
}

export type MetaPublishOptions = { draft?: boolean; log?: (m: string) => void };

export async function publishToMeta(req: PublishRequest, opts: MetaPublishOptions = {}): Promise<PublishResult> {
  const { page, signal } = req;
  if (!isMetaConnected(page)) {
    const why =
      page.tokenStatus === "invalid" ? "token-ul a expirat" :
      page.tokenStatus === "no_permission" ? "contul nu are drept de postare pe ea" :
      page.tokenStatus === "missing" ? "contul conectat nu mai are acces la ea" : "nu e conectata";
    throw new PublishError(`${page.name}: ${why}. Mergi la Conectari si reconecteaza contul.`, { retryable: false });
  }
  let token: string;
  try {
    token = pageToken(page);
  } catch (e) {
    throw new PublishError(`${page.name}: ${(e as Error).message}`, { retryable: false });
  }
  try {
    const base = { token, videoFile: req.videoFile, caption: req.caption, title: req.title, firstComment: req.firstComment, signal, log: opts.log };
    if (page.platform === "facebook") {
      return await publishFacebookReel(page.externalId!, { ...base, state: opts.draft ? "DRAFT" : "PUBLISHED" });
    }
    const quota = await instagramQuota(page.externalId!, token, signal);
    if (quota && quota.used >= quota.total) {
      throw new PublishError(`${page.name} a atins limita Instagram de ${quota.total} postari prin API in 24h.`, { retryable: true, retryAfterMs: 3 * HOUR });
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
