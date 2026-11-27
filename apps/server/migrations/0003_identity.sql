CREATE TABLE `profile` (
	`user_id` text PRIMARY KEY NOT NULL,
	`guest_name` text,
	`language` text DEFAULT 'ar' NOT NULL,
	`avatar_id` text NOT NULL,
	`frame_id` text,
	`card_back_id` text,
	`table_theme_id` text,
	`xp` integer DEFAULT 0 NOT NULL,
	`level` integer DEFAULT 1 NOT NULL,
	`matches_played` integer DEFAULT 0 NOT NULL,
	`wins` integer DEFAULT 0 NOT NULL,
	`biggest_pot` integer DEFAULT 0 NOT NULL,
	`bonus_streak` integer DEFAULT 0 NOT NULL,
	`last_bonus_day` text,
	`chat_muted_until` integer,
	`blocked_at` integer,
	`blocked_until` integer,
	`block_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "profile_language_check" CHECK("profile"."language" IN ('ar', 'fr', 'en')),
	CONSTRAINT "profile_guest_name_check" CHECK("profile"."guest_name" IS NULL OR length("profile"."guest_name") BETWEEN 2 AND 20),
	CONSTRAINT "profile_xp_check" CHECK("profile"."xp" >= 0),
	CONSTRAINT "profile_level_check" CHECK("profile"."level" >= 1),
	CONSTRAINT "profile_counts_check" CHECK("profile"."matches_played" >= 0 AND "profile"."wins" >= 0)
);
--> statement-breakpoint
CREATE TABLE `signup_event` (
	`id` text PRIMARY KEY NOT NULL,
	`ip_hash` text NOT NULL,
	`device_hash` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `signup_event_ip_idx` ON `signup_event` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `signup_event_device_idx` ON `signup_event` (`device_hash`,`created_at`);