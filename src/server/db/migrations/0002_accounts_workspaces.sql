CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'user' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_login_at" bigint,
	"created_at" bigint NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text,
	"name" text NOT NULL,
	"color" text DEFAULT '#b8ff3c' NOT NULL,
	"notes" text,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meta_accounts" DROP CONSTRAINT "meta_accounts_fb_user_id_unique";--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "edits" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "meta_accounts" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "workspace_id" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "followers" integer;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "stats_at" bigint;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "shopify_domain" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "shopify_token_enc" text;--> statement-breakpoint
ALTER TABLE "post_targets" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "post_targets" ADD COLUMN "views" integer;--> statement-breakpoint
ALTER TABLE "post_targets" ADD COLUMN "likes" integer;--> statement-breakpoint
ALTER TABLE "post_targets" ADD COLUMN "comments" integer;--> statement-breakpoint
ALTER TABLE "post_targets" ADD COLUMN "stats_at" bigint;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "renders" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "owner_id" text;--> statement-breakpoint
CREATE INDEX "workspaces_owner_idx" ON "workspaces" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "pages" ADD CONSTRAINT "pages_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "meta_accounts_owner_fb_idx" ON "meta_accounts" USING btree ("owner_id","fb_user_id");--> statement-breakpoint
CREATE INDEX "pages_owner_idx" ON "pages" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "pages_workspace_idx" ON "pages" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "workspaces" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "videos_owner_idx" ON "videos" USING btree ("owner_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "posts_owner_idx" ON "posts" USING btree ("owner_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "post_targets_owner_idx" ON "post_targets" USING btree ("owner_id");
