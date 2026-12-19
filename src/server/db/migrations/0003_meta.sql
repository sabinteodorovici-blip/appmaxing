CREATE TABLE `meta_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`fb_user_id` text NOT NULL,
	`name` text NOT NULL,
	`label` text,
	`user_token_enc` text NOT NULL,
	`token_expires_at` integer,
	`scopes` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'ok' NOT NULL,
	`last_error` text,
	`last_sync_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `meta_accounts_fb_user_id_unique` ON `meta_accounts` (`fb_user_id`);--> statement-breakpoint
ALTER TABLE `pages` ADD `external_id` text;--> statement-breakpoint
ALTER TABLE `pages` ADD `meta_account_id` text REFERENCES meta_accounts(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `pages` ADD `access_token_enc` text;--> statement-breakpoint
ALTER TABLE `pages` ADD `avatar_url` text;--> statement-breakpoint
ALTER TABLE `pages` ADD `linked_page_id` text;--> statement-breakpoint
ALTER TABLE `pages` ADD `token_status` text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `pages` ADD `connected_at` integer;