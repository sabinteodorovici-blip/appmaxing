CREATE TABLE "page_content" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text,
	"page_id" text NOT NULL,
	"video_id" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_stats_daily" (
	"page_id" text NOT NULL,
	"day" text NOT NULL,
	"followers" integer,
	"reach" integer,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_descriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text,
	"workspace_id" text,
	"text" text NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"page_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "text_overlays" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text,
	"workspace_id" text,
	"video_id" text,
	"text" text NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"page_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "insights" jsonb;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "bio_link" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "profile_url" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "story_link" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "repurpose" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "workspace_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "workspace_id" text;--> statement-breakpoint
ALTER TABLE "page_content" ADD CONSTRAINT "page_content_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_content" ADD CONSTRAINT "page_content_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_stats_daily" ADD CONSTRAINT "page_stats_daily_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_descriptions" ADD CONSTRAINT "post_descriptions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_overlays" ADD CONSTRAINT "text_overlays_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "text_overlays" ADD CONSTRAINT "text_overlays_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "page_content_page_video_idx" ON "page_content" USING btree ("page_id","video_id");--> statement-breakpoint
CREATE INDEX "page_content_video_idx" ON "page_content" USING btree ("video_id");--> statement-breakpoint
CREATE UNIQUE INDEX "page_stats_daily_pk" ON "page_stats_daily" USING btree ("page_id","day");--> statement-breakpoint
CREATE INDEX "post_descriptions_ws_idx" ON "post_descriptions" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "text_overlays_ws_idx" ON "text_overlays" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "text_overlays_video_idx" ON "text_overlays" USING btree ("video_id");--> statement-breakpoint
ALTER TABLE "videos" ADD CONSTRAINT "videos_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "videos_workspace_idx" ON "videos" USING btree ("workspace_id");
--> statement-breakpoint
ALTER TABLE "page_content" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "page_stats_daily" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "post_descriptions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "text_overlays" ENABLE ROW LEVEL SECURITY;
