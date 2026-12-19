import type { Page } from "../services/pages";

/**
 * Contractul comun pentru publisher-i (Meta, mai tarziu TikTok/YouTube).
 * Scheduler-ul decide cand si de cate ori se apeleaza; publisher-ul doar urca si publica.
 */
export type PublishRequest = {
  targetId: string;
  postId: string;
  page: Page;
  videoFile: string; // cale absoluta mp4
  thumbFile: string | null;
  caption: string;
  firstComment: string | null;
  title: string;
  signal: AbortSignal;
};

export type PublishResult = { externalId: string; url?: string | null };

export class PublishError extends Error {
  retryable: boolean;
  retryAfterMs?: number;
  constructor(message: string, opts: { retryable?: boolean; retryAfterMs?: number } = {}) {
    super(message);
    this.name = "PublishError";
    this.retryable = opts.retryable ?? false;
    this.retryAfterMs = opts.retryAfterMs;
  }
}

export interface Publisher {
  id: string;
  platforms: Array<"facebook" | "instagram" | "youtube" | "tiktok">;
  canPublish(page: Page): boolean;
  publish(req: PublishRequest): Promise<PublishResult>;
}
