CREATE TABLE `quick_pair_log` (
	`user_low` text NOT NULL,
	`user_high` text NOT NULL,
	`utc_day` text NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`user_low`, `user_high`, `utc_day`),
	CONSTRAINT "quick_pair_log_order" CHECK("quick_pair_log"."user_low" < "quick_pair_log"."user_high"),
	CONSTRAINT "quick_pair_log_positive" CHECK("quick_pair_log"."count" > 0)
);
--> statement-breakpoint
CREATE INDEX `quick_pair_log_day_idx` ON `quick_pair_log` (`utc_day`);