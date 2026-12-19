CREATE TABLE `post_targets` (
	`id` text PRIMARY KEY NOT NULL,
	`post_id` text NOT NULL,
	`page_id` text NOT NULL,
	`render_id` text,
	`caption` text DEFAULT '' NOT NULL,
	`scheduled_at` integer,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`publisher` text,
	`external_id` text,
	`external_url` text,
	`error` text,
	`started_at` integer,
	`published_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`render_id`) REFERENCES `renders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `targets_due_idx` ON `post_targets` (`status`,`scheduled_at`);--> statement-breakpoint
CREATE INDEX `targets_page_idx` ON `post_targets` (`page_id`,`scheduled_at`);--> statement-breakpoint
CREATE INDEX `targets_post_idx` ON `post_targets` (`post_id`);--> statement-breakpoint
CREATE TABLE `posts` (
	`id` text PRIMARY KEY NOT NULL,
	`edit_id` text,
	`title` text NOT NULL,
	`caption` text DEFAULT '' NOT NULL,
	`hashtags` text DEFAULT '[]' NOT NULL,
	`first_comment` text,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`seed` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`edit_id`) REFERENCES `edits`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `posts_created_idx` ON `posts` (`created_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `pages` ADD `posts_per_day` integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE `pages` ADD `min_gap_minutes` integer DEFAULT 150 NOT NULL;--> statement-breakpoint
ALTER TABLE `pages` ADD `active_from` integer DEFAULT 480 NOT NULL;--> statement-breakpoint
ALTER TABLE `pages` ADD `active_to` integer DEFAULT 1320 NOT NULL;--> statement-breakpoint
ALTER TABLE `pages` ADD `timezone` text DEFAULT 'Europe/Bucharest' NOT NULL;--> statement-breakpoint
ALTER TABLE `pages` ADD `hashtags` text DEFAULT '[]' NOT NULL;