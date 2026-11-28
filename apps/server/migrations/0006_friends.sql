CREATE TABLE `friendship` (
	`user_low` text NOT NULL,
	`user_high` text NOT NULL,
	`request_id` text NOT NULL,
	`requested_by` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_low`, `user_high`),
	FOREIGN KEY (`user_low`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_high`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "friendship_order_check" CHECK("friendship"."user_low" < "friendship"."user_high"),
	CONSTRAINT "friendship_requester_check" CHECK("friendship"."requested_by" IN ("friendship"."user_low", "friendship"."user_high")),
	CONSTRAINT "friendship_status_check" CHECK("friendship"."status" IN ('pending', 'accepted'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `friendship_request_id_unique` ON `friendship` (`request_id`);--> statement-breakpoint
CREATE INDEX `friendship_high_idx` ON `friendship` (`user_high`);--> statement-breakpoint
ALTER TABLE `profile` ADD `last_seen_at` integer;