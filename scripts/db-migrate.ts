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
  const err = e as Error & { cause?: Error & { code?: string } };
  console.error("[db] migrarea a esuat:", err.message);
  const cause = err.cause;
  if (cause) {
    console.error(`[db] cauza: ${cause.message}${cause.code ? ` (cod ${cause.code})` : ""}`);
    if (/password authentication failed/i.test(cause.message)) {
      console.error("[db] Parola din DATABASE_URL / DIRECT_DATABASE_URL e gresita (Supabase > Database > Reset password).");
    } else if (/tenant or user not found/i.test(cause.message)) {
      console.error("[db] Host-ul pooler-ului nu se potriveste cu proiectul. Copiaza din nou URL-ul din Supabase > Connect.");
    }
  }
  process.exit(1);
});
