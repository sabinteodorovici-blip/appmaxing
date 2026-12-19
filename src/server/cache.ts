import fs from "node:fs";
import path from "node:path";
import { config } from "./config";

/**
 * Cu storage in cloud, folderul local e doar cache: stergem ce n-a mai fost atins de N zile.
 * Cu storage local nu stergem nimic (acolo sunt chiar fisierele).
 */
export function pruneCache(days: number) {
  if (config.storageDriver !== "s3" || !days || days <= 0) return 0;
  const limit = Date.now() - days * 86400_000;
  let removed = 0;
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (fs.statSync(p).atimeMs < limit && fs.statSync(p).mtimeMs < limit) {
        fs.rmSync(p, { force: true });
        removed++;
      }
    }
  };
  walk(config.storageDir);
  return removed;
}
