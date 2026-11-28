CREATE TABLE `weekly_score` (
	`user_id` text NOT NULL,
	`iso_week` text NOT NULL,
	`coins_won` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `iso_week`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `weekly_score_board_idx` ON `weekly_score` (`iso_week`,"coins_won" DESC);--> statement-breakpoint
ALTER TABLE `profile` ADD `leaderboard_hidden` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `profile_wins_idx` ON `profile` (`wins`);