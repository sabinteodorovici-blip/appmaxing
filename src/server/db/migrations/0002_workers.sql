CREATE TABLE "workers" (
	"id" text PRIMARY KEY NOT NULL,
	"last_seen" bigint NOT NULL,
	"started_at" bigint NOT NULL,
	"info" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workers" ENABLE ROW LEVEL SECURITY;
