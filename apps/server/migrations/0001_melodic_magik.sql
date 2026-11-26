CREATE TABLE `match` (
	`id` text PRIMARY KEY NOT NULL,
	`table_code` text NOT NULL,
	`mode` text NOT NULL,
	`kind` text NOT NULL,
	`stake` integer NOT NULL,
	`status` text NOT NULL,
	`winner_team` integer,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "match_mode_check" CHECK("match"."mode" IN ('1v1', '2v2')),
	CONSTRAINT "match_kind_check" CHECK("match"."kind" IN ('private', 'quick', 'practice')),
	CONSTRAINT "match_stake_check" CHECK("match"."stake" >= 0),
	CONSTRAINT "match_status_check" CHECK("match"."status" IN ('running', 'finished', 'abandoned')),
	CONSTRAINT "match_winner_check" CHECK("match"."winner_team" IS NULL OR "match"."winner_team" IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `match_table_code_idx` ON `match` (`table_code`);--> statement-breakpoint
CREATE TABLE `match_player` (
	`match_id` text NOT NULL,
	`seat` integer NOT NULL,
	`user_id` text,
	`is_bot` integer NOT NULL,
	`team` integer NOT NULL,
	`left_at` integer,
	`result` text,
	`net_coins` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`match_id`, `seat`),
	FOREIGN KEY (`match_id`) REFERENCES `match`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "match_player_seat_check" CHECK("match_player"."seat" BETWEEN 0 AND 3),
	CONSTRAINT "match_player_bot_check" CHECK("match_player"."is_bot" IN (0, 1)),
	CONSTRAINT "match_player_team_check" CHECK("match_player"."team" IN (0, 1)),
	CONSTRAINT "match_player_result_check" CHECK("match_player"."result" IS NULL OR "match_player"."result" IN ('won', 'lost', 'forfeited'))
);
--> statement-breakpoint
CREATE INDEX `match_player_user_idx` ON `match_player` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `match_player_match_user_unique` ON `match_player` (`match_id`,`user_id`) WHERE "match_player"."user_id" IS NOT NULL;