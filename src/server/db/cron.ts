import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { DB } from "./client";

export const CRON_SECRET_KEY = "cronSecret";

/**
 * Alertele trebuie sa mearga si cu Mac-ul inchis, iar Vercel Hobby are cron doar o data pe zi:
 * baza Supabase cheama singura site-ul la 10 minute (pg_cron + pg_net).
 */
export async function scheduleAlerts(db: DB, appUrl: string) {
  const url = `${appUrl.replace(/\/$/, "")}/api/cron/alerts`;
  if (!/^https:\/\/[a-z0-9.-]+\/api\/cron\/alerts$/i.test(url)) throw new Error("APP_URL is not a public https address");
  await db.execute(sql`create extension if not exists pg_cron`);
  await db.execute(sql`create extension if not exists pg_net`);
  await db.execute(sql`insert into settings (key, value, updated_at) values (${CRON_SECRET_KEY}, to_jsonb(${randomBytes(32).toString("hex")}::text), ${Date.now()}) on conflict (key) do nothing`);
  // Comanda citeste secretul la fiecare rulare, ca sa nu ramana scris in cron.job.
  const command = `select net.http_post(url := '${url}', headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select value #>> '{}' from public.settings where key = '${CRON_SECRET_KEY}')), body := '{}'::jsonb, timeout_milliseconds := 120000)`;
  await db.execute(sql`select cron.schedule('appmaxing-alerts', '*/10 * * * *', ${command})`);
}
