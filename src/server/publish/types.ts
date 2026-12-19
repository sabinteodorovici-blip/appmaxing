import type { schema } from "../db/client";

export type Page = typeof schema.pages.$inferSelect;
export type Platform = "facebook" | "instagram" | "youtube" | "tiktok";

export type PublishRequest = {
  targetId: string;
  postId: string;
  page: Page;
  videoFile: string; // cale absoluta catre mp4
  thumbFile: string | null;
  caption: string;
  firstComment: string | null;
  title: string;
  signal: AbortSignal;
};

export type PublishResult = { externalId: string; url?: string | null };

/** Eroare de publicare. retryable = reincerc automat (backoff), altfel postarea ramane esuata. */
export class PublishError extends Error {
  retryable: boolean;
  retryAfterMs?: number;
  constructor(message: string, opts: { retryable?: boolean; retryAfterMs?: number } = {}) {
    super(message);
    this.name = "PublishError";
    this.retryable = opts.retryable ?? true;
    this.retryAfterMs = opts.retryAfterMs;
  }
}

export interface Publisher {
  id: string;
  platforms: Platform[];
  canPublish(page: Page): boolean;
  publish(req: PublishRequest): Promise<PublishResult>;
}
