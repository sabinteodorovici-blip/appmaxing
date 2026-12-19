import { mockPublisher } from "./mock";
import type { Page, Publisher } from "./types";

/**
 * Publisherii reali. Modulul Meta adauga aici `metaPublisher`.
 * PUBLISHER_MODE=mock (implicit) -> totul merge prin mock, nimic nu iese din aplicatie.
 * PUBLISHER_MODE=live -> primul publisher care stie sa publice pe Pagina respectiva.
 */
const PUBLISHERS: Publisher[] = [];

export function registerPublisher(p: Publisher) {
  if (!PUBLISHERS.some((x) => x.id === p.id)) PUBLISHERS.push(p);
}

export function publisherMode(): "mock" | "live" {
  return process.env.PUBLISHER_MODE === "live" ? "live" : "mock";
}

export function resolvePublisher(page: Page): Publisher {
  if (publisherMode() === "mock") return mockPublisher;
  const p = PUBLISHERS.find((x) => x.platforms.includes(page.platform as Publisher["platforms"][number]) && x.canPublish(page));
  if (!p) throw new Error(`Pagina ${page.name} nu e conectata la ${page.platform}. Conecteaz-o din Conectari.`);
  return p;
}

export { PublishError } from "./types";
export type { Publisher, PublishRequest, PublishResult } from "./types";
