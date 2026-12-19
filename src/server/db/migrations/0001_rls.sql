-- Pe Supabase, tabelele din schema public sunt expuse automat prin API-ul REST (PostgREST).
-- Aplicatia se conecteaza direct la Postgres ca proprietar al tabelelor, deci nu are nevoie de API.
-- Activam RLS fara nicio politica: API-ul public (cheile anon/authenticated) nu poate citi sau scrie nimic,
-- iar conexiunea directa a aplicatiei (proprietarul tabelelor) nu e afectata.
-- Pe un Postgres obisnuit (local) comenzile sunt inofensive.
ALTER TABLE "assets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "edits" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "meta_accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "pages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "post_targets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "posts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "renders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "templates" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "transcripts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "videos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "workers" ENABLE ROW LEVEL SECURITY;
