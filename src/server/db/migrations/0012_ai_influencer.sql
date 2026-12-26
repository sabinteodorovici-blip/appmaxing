CREATE TABLE "ai_reposts" (
	"page_id" text NOT NULL,
	"external_id" text NOT NULL,
	"views_7" integer,
	"views_7_at" bigint,
	"video_id" text,
	"status" text DEFAULT 'tracking' NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	"post_id" text,
	"error" text,
	"credit_answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "ai_influencer" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "ai_settings" jsonb;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "ai_kit" jsonb;--> statement-breakpoint
ALTER TABLE "ai_reposts" ADD CONSTRAINT "ai_reposts_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_reposts" ADD CONSTRAINT "ai_reposts_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_reposts" ADD CONSTRAINT "ai_reposts_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_reposts_pk" ON "ai_reposts" USING btree ("page_id","external_id");--> statement-breakpoint
CREATE INDEX "ai_reposts_post_idx" ON "ai_reposts" USING btree ("post_id");--> statement-breakpoint
ALTER TABLE "ai_reposts" ENABLE ROW LEVEL SECURITY;