import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { newId } from "@/lib/utils";
import { PublishError, type Publisher } from "./types";

/**
 * Publisher de test: nu trimite nimic nicaieri, doar scrie in storage/mock-published.jsonl.
 * MOCK_PUBLISH_FAIL_RATE (0..1) simuleaza erori ca sa vezi reincercarile.
 */
export const mockPublisher: Publisher = {
  id: "mock",
  platforms: ["facebook", "instagram", "youtube", "tiktok"],
  canPublish: () => true,
  async publish(req) {
    const delay = Number(process.env.MOCK_PUBLISH_DELAY_MS ?? 1200);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, delay);
      req.signal.addEventListener("abort", () => {
        clearTimeout(t);
        reject(new Error("canceled"));
      });
    });
    if (!fs.existsSync(req.videoFile)) throw new PublishError("The video file is missing", { retryable: false });
    const failRate = Number(process.env.MOCK_PUBLISH_FAIL_RATE ?? 0);
    if (failRate > 0 && Math.random() < failRate) throw new PublishError("Simulated error (mock)", { retryable: true });
    const externalId = newId("mock");
    const line = {
      at: new Date().toISOString(),
      externalId,
      page: req.page.name,
      platform: req.page.platform,
      video: path.relative(config.storageDir, req.videoFile),
      caption: req.caption,
      firstComment: req.firstComment,
    };
    fs.mkdirSync(config.storageDir, { recursive: true });
    fs.appendFileSync(path.join(config.storageDir, "mock-published.jsonl"), JSON.stringify(line) + "\n");
    return { externalId, url: null };
  },
};
