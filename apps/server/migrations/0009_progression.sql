CREATE TABLE `achievement_unlock` (
	`user_id` text NOT NULL,
	`achievement_key` text NOT NULL,
	`unlocked_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `achievement_key`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `mission_assignment` (
	`user_id` text NOT NULL,
	`utc_day` text NOT NULL,
	`slot` integer NOT NULL,
	`mission_key` text NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`target` integer NOT NULL,
	`completed_at` integer,
	`reward_txn_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `utc_day`, `slot`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reward_txn_id`) REFERENCES `ledger_txn`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "mission_assignment_slot_check" CHECK("mission_assignment"."slot" BETWEEN 0 AND 2),
	CONSTRAINT "mission_assignment_progress_check" CHECK("mission_assignment"."target" >= 1 AND "mission_assignment"."progress" BETWEEN 0 AND "mission_assignment"."target")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mission_assignment_key_unique` ON `mission_assignment` (`user_id`,`utc_day`,`mission_key`);--> statement-breakpoint
CREATE INDEX `mission_assignment_day_idx` ON `mission_assignment` (`utc_day`);--> statement-breakpoint
CREATE INDEX `mission_assignment_reward_idx` ON `mission_assignment` (`reward_txn_id`);--> statement-breakpoint
CREATE TABLE `owned_item` (
	`user_id` text NOT NULL,
	`item_id` text NOT NULL,
	`source` text NOT NULL,
	`acquired_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `item_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "owned_item_source_check" CHECK("owned_item"."source" IN ('free', 'level', 'shop', 'achievement'))
);
--> statement-breakpoint
ALTER TABLE `match_player` ADD `progressed_at` integer;