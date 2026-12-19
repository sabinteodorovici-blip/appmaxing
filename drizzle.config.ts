import { defineConfig } from "drizzle-kit";

// Migrarile se genereaza din schema (pnpm db:generate) si se aplica cu pnpm db:migrate.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./src/server/db/migrations",
  dbCredentials: { url: process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgres://localhost:5432/appmaxing" },
});
