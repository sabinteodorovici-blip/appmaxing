// Aplica migrarile Drizzle pe baza din DATABASE_URL / DIRECT_DATABASE_URL.
// Ruleaza la `pnpm dev`, la build pe Vercel (vercel-build) si la pornirea worker-ului.
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const { runMigrations, directDatabaseUrl, closeDb } = await import("../src/server/db/client");
  const url = directDatabaseUrl();
  const shown = url.replace(/\/\/([^:@/]+):[^@]+@/, "//$1:***@");
  if (process.env.VERCEL && !process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
    console.error("[db] Lipseste DATABASE_URL in Vercel > Settings > Environment Variables. Vezi docs/DEPLOY.md.");
    process.exit(1);
  }
  console.log(`[db] aplic migrarile pe ${shown}`);
  await runMigrations();
  await closeDb();
  console.log("[db] gata");
}

main().catch((e) => {
  console.error("[db] migrarea a esuat:", (e as Error).message);
  process.exit(1);
});
