CREATE TABLE `coin_account` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`user_id` text,
	`match_id` text,
	`balance` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "coin_account_kind_check" CHECK("coin_account"."kind" IN ('user', 'escrow', 'mint', 'burn')),
	CONSTRAINT "coin_account_balance_check" CHECK("coin_account"."kind" IN ('mint', 'burn') OR "coin_account"."balance" >= 0),
	CONSTRAINT "coin_account_user_check" CHECK("coin_account"."kind" = 'user' OR "coin_account"."user_id" IS NULL),
	CONSTRAINT "coin_account_match_check" CHECK(("coin_account"."kind" = 'escrow') = ("coin_account"."match_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `coin_account_user_unique` ON `coin_account` (`user_id`) WHERE "coin_account"."kind" = 'user';--> statement-breakpoint
CREATE UNIQUE INDEX `coin_account_match_unique` ON `coin_account` (`match_id`) WHERE "coin_account"."kind" = 'escrow';--> statement-breakpoint
CREATE TABLE `daily_claim` (
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`utc_day` text NOT NULL,
	`txn_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `kind`, `utc_day`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`txn_id`) REFERENCES `ledger_txn`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "daily_claim_kind_check" CHECK("daily_claim"."kind" IN ('bonus', 'rescue'))
);
--> statement-breakpoint
CREATE INDEX `daily_claim_txn_idx` ON `daily_claim` (`txn_id`);--> statement-breakpoint
CREATE TABLE `ledger_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`txn_id` text NOT NULL,
	`account_id` text NOT NULL,
	`amount` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`txn_id`) REFERENCES `ledger_txn`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `coin_account`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ledger_entry_amount_check" CHECK("ledger_entry"."amount" <> 0)
);
--> statement-breakpoint
CREATE INDEX `ledger_entry_txn_idx` ON `ledger_entry` (`txn_id`);--> statement-breakpoint
CREATE INDEX `ledger_entry_account_idx` ON `ledger_entry` (`account_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `ledger_txn` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`actor_user_id` text,
	`match_id` text,
	`memo` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "ledger_txn_kind_check" CHECK("kind" IN ('start_grant', 'daily_bonus', 'rescue', 'stake_lock', 'payout', 'forfeit', 'transfer', 'purchase', 'mission_reward', 'admin_correction', 'account_closure')),
	CONSTRAINT "ledger_txn_memo_check" CHECK("ledger_txn"."kind" <> 'admin_correction' OR "ledger_txn"."memo" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ledger_txn_idempotency_key_unique` ON `ledger_txn` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `ledger_txn_actor_idx` ON `ledger_txn` (`actor_user_id`);--> statement-breakpoint
CREATE INDEX `ledger_txn_match_idx` ON `ledger_txn` (`match_id`);--> statement-breakpoint
CREATE TABLE `reconciliation_run` (
	`id` text PRIMARY KEY NOT NULL,
	`ran_at` integer NOT NULL,
	`ok` integer NOT NULL,
	`details` text NOT NULL,
	CONSTRAINT "reconciliation_run_ok_check" CHECK("reconciliation_run"."ok" IN (0, 1))
);
--> statement-breakpoint
INSERT INTO `coin_account` (`id`, `kind`, `balance`, `created_at`, `updated_at`) VALUES ('mint', 'mint', 0, 0, 0), ('burn', 'burn', 0, 0, 0);
