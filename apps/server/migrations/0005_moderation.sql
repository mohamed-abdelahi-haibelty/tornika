CREATE TABLE `report` (
	`id` text PRIMARY KEY NOT NULL,
	`reporter_id` text NOT NULL,
	`reported_id` text NOT NULL,
	`table_code` text NOT NULL,
	`messages` text NOT NULL,
	`reason` text NOT NULL,
	`note` text,
	`status` text DEFAULT 'open' NOT NULL,
	`reviewed_by` text,
	`created_at` integer NOT NULL,
	`reviewed_at` integer,
	FOREIGN KEY (`reporter_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reported_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "report_not_self" CHECK("report"."reporter_id" <> "report"."reported_id"),
	CONSTRAINT "report_reason_check" CHECK("report"."reason" IN ('abuse', 'cheating', 'offensive_name', 'spam', 'other')),
	CONSTRAINT "report_note_check" CHECK("report"."note" IS NULL OR length("report"."note") <= 200),
	CONSTRAINT "report_status_check" CHECK("report"."status" IN ('open', 'dismissed', 'actioned'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `report_reporter_reported_table_unique` ON `report` (`reporter_id`,`reported_id`,`table_code`);--> statement-breakpoint
CREATE INDEX `report_reported_idx` ON `report` (`reported_id`);--> statement-breakpoint
CREATE TABLE `user_block` (
	`blocker_id` text NOT NULL,
	`blocked_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`blocker_id`, `blocked_id`),
	FOREIGN KEY (`blocker_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`blocked_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_block_not_self" CHECK("user_block"."blocker_id" <> "user_block"."blocked_id")
);
--> statement-breakpoint
CREATE INDEX `user_block_blocked_idx` ON `user_block` (`blocked_id`);