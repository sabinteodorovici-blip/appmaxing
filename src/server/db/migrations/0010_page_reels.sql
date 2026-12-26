CREATE TABLE "page_reels" (
	"page_id" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"title" text DEFAULT '' NOT NULL,
	"thumb_url" text,
	"views" integer,
	"likes" integer,
	"comments" integer,
	"published_at" bigint,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "stats_error" text;--> statement-breakpoint
ALTER TABLE "page_reels" ADD CONSTRAINT "page_reels_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "page_reels_pk" ON "page_reels" USING btree ("page_id","external_id");--> statement-breakpoint
CREATE INDEX "page_reels_published_idx" ON "page_reels" USING btree ("published_at");--> statement-breakpoint
ALTER TABLE "page_reels" ENABLE ROW LEVEL SECURITY;
