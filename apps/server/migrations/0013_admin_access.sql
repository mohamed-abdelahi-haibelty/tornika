CREATE TABLE `admin_action` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_id` text,
	`kind` text NOT NULL,
	`target_user_id` text,
	`report_id` text,
	`ledger_txn_id` text,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`ledger_txn_id`) REFERENCES `ledger_txn`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "admin_action_kind_check" CHECK("admin_action"."kind" IN ('dismiss_report', 'mute_chat', 'block_account', 'unblock_account', 'coin_correction'))
);
--> statement-breakpoint
CREATE INDEX `admin_action_target_idx` ON `admin_action` (`target_user_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `session` ADD `passkey_authenticated_at` integer;