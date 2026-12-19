import { mockPublisher } from "./mock";
import { metaPublisher } from "../meta/publisher";
import { getPublisherModeSetting } from "../services/settings";
import type { Page, Publisher } from "./types";

/**
 * Publisherii reali (Meta: Facebook Reels + Instagram Reels).
 * Modul se alege din Postari > Reguli (salvat in DB); fara alegere, din PUBLISHER_MODE.
 * mock (implicit) -> totul merge prin mock, nimic nu iese din aplicatie.
 * live -> primul publisher care stie sa publice pe Pagina respectiva.
 */
const PUBLISHERS: Publisher[] = [metaPublisher];

export function registerPublisher(p: Publisher) {
  if (!PUBLISHERS.some((x) => x.id === p.id)) PUBLISHERS.push(p);
}

export async function publisherMode(): Promise<"mock" | "live"> {
  return (await getPublisherModeSetting()) ?? (process.env.PUBLISHER_MODE === "live" ? "live" : "mock");
}

export async function resolvePublisher(page: Page): Promise<Publisher> {
  if ((await publisherMode()) === "mock") return mockPublisher;
  const p = PUBLISHERS.find((x) => x.platforms.includes(page.platform as Publisher["platforms"][number]) && x.canPublish(page));
  if (!p) throw new Error(`Page ${page.name} is not connected to ${page.platform}. Connect it from Connections.`);
  return p;
}

export { PublishError } from "./types";
export type { Publisher, PublishRequest, PublishResult } from "./types";
