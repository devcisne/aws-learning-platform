CREATE TABLE `attempt_questions` (
	`attempt_id` text NOT NULL,
	`position` integer NOT NULL,
	`question_key` text NOT NULL,
	`topic_slug` text NOT NULL,
	`domain_slug` text NOT NULL,
	`snapshot` text NOT NULL,
	`selected_option_ids` text,
	`is_correct` integer,
	`answered_at` integer,
	PRIMARY KEY(`attempt_id`, `position`),
	FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attempt_questions_attempt_id_question_key_unique` ON `attempt_questions` (`attempt_id`,`question_key`);--> statement-breakpoint
CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`mode` text NOT NULL,
	`topic_slug` text,
	`status` text NOT NULL,
	`total_questions` integer NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`time_limit_seconds` integer,
	`expires_at` integer,
	`finish_reason` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "attempts_mode_check" CHECK("attempts"."mode" in ('topic', 'mixed', 'exam')),
	CONSTRAINT "attempts_status_check" CHECK("attempts"."status" in ('in_progress', 'completed')),
	CONSTRAINT "attempts_finish_reason_check" CHECK("attempts"."finish_reason" in ('manual', 'expired'))
);
--> statement-breakpoint
CREATE INDEX `attempts_user_id_status_index` ON `attempts` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_user_id_index` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);