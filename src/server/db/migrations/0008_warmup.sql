ALTER TABLE "pages" ADD COLUMN "warmup_from" bigint;--> statement-breakpoint
-- Paginile noi care au deja autopilot pornit, dar n-au publicat nimic: incep incalzirea de acum.
UPDATE "pages" SET "warmup_from" = (extract(epoch from now()) * 1000)::bigint
WHERE "autopilot" = true AND NOT EXISTS (SELECT 1 FROM "post_targets" t WHERE t."page_id" = "pages"."id" AND t."status" = 'published');
