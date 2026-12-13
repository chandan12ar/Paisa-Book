CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`bank` text DEFAULT 'other' NOT NULL,
	`last4` text,
	`type` text DEFAULT 'savings' NOT NULL,
	`isOwn` integer DEFAULT true NOT NULL,
	`lastBalance` integer,
	`lastBalanceAt` text,
	`color` text,
	`archived` integer DEFAULT false NOT NULL,
	`pending` integer DEFAULT false NOT NULL,
	`sortOrder` integer DEFAULT 0 NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `alerts_log` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`refId` text NOT NULL,
	`firedAt` text NOT NULL,
	`payload` text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`month` text NOT NULL,
	`amount` integer NOT NULL,
	`rollover` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`emoji` text NOT NULL,
	`color` text NOT NULL,
	`group` text NOT NULL,
	`isBuiltIn` integer DEFAULT true NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`sortOrder` integer DEFAULT 0 NOT NULL,
	`monthlyLimit` integer
);
--> statement-breakpoint
CREATE TABLE `category_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`pattern` text NOT NULL,
	`field` text DEFAULT 'any' NOT NULL,
	`categoryId` text NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`createdBy` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `goal_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`goalId` text NOT NULL,
	`amount` integer NOT NULL,
	`date` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `goals` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`target` integer NOT NULL,
	`dueDate` text,
	`archived` integer DEFAULT false NOT NULL,
	`legacyId` text
);
--> statement-breakpoint
CREATE TABLE `inbox_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`receivedAt` text NOT NULL,
	`sender` text,
	`textEnc` text,
	`rawHash` text NOT NULL,
	`source` text DEFAULT 'paste' NOT NULL,
	`status` text NOT NULL,
	`reason` text,
	`txnId` text,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inbox_hash_idx` ON `inbox_messages` (`rawHash`);--> statement-breakpoint
CREATE TABLE `income_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`expectedDay` integer,
	`amount` integer,
	`accountId` text
);
--> statement-breakpoint
CREATE TABLE `instalments` (
	`id` text PRIMARY KEY NOT NULL,
	`obligationId` text NOT NULL,
	`dueDate` text NOT NULL,
	`amount` integer,
	`status` text DEFAULT 'upcoming' NOT NULL,
	`paidTxnIds` text DEFAULT '[]' NOT NULL,
	`resolvedAt` text,
	`note` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inst_obl_due_idx` ON `instalments` (`obligationId`,`dueDate`);--> statement-breakpoint
CREATE TABLE `lend_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`lendId` text NOT NULL,
	`amount` integer NOT NULL,
	`date` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `lends` (
	`id` text PRIMARY KEY NOT NULL,
	`person` text NOT NULL,
	`direction` text NOT NULL,
	`amount` integer NOT NULL,
	`date` text NOT NULL,
	`dueDate` text,
	`note` text,
	`settledAt` text,
	`legacyId` text
);
--> statement-breakpoint
CREATE TABLE `merchants` (
	`id` text PRIMARY KEY NOT NULL,
	`keyIndex` text NOT NULL,
	`displayName` text NOT NULL,
	`isPerson` integer,
	`defaultCategoryId` text,
	`countAsSpend` integer DEFAULT true NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchants_key_idx` ON `merchants` (`keyIndex`);--> statement-breakpoint
CREATE TABLE `obligations` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`lender` text,
	`amount` integer,
	`dueDay` integer NOT NULL,
	`debitAccountId` text,
	`mandate` text DEFAULT 'manual' NOT NULL,
	`startDate` text NOT NULL,
	`endDate` text,
	`totalInstalments` integer,
	`principal` integer,
	`ratePct` integer,
	`matchKeywords` text DEFAULT '[]' NOT NULL,
	`remindDays` text DEFAULT '[3,1,0]' NOT NULL,
	`graceDays` integer DEFAULT 2 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`notes` text,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`time` text,
	`amount` integer NOT NULL,
	`direction` text NOT NULL,
	`kind` text NOT NULL,
	`accountId` text,
	`merchantId` text,
	`categoryId` text,
	`payMethod` text DEFAULT 'other' NOT NULL,
	`note` text,
	`merchantRaw` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`splitGroupId` text,
	`source` text NOT NULL,
	`rawHash` text,
	`reference` text,
	`linkedTxnId` text,
	`emiInstalmentId` text,
	`confidence` integer DEFAULT 100 NOT NULL,
	`reviewStatus` text DEFAULT 'confirmed' NOT NULL,
	`excludedFromSpend` integer DEFAULT false NOT NULL,
	`receiptUri` text,
	`legacyId` text,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updatedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deletedAt` text
);
--> statement-breakpoint
CREATE INDEX `txn_date_idx` ON `transactions` (`date`);--> statement-breakpoint
CREATE INDEX `txn_account_idx` ON `transactions` (`accountId`);--> statement-breakpoint
CREATE INDEX `txn_category_idx` ON `transactions` (`categoryId`);--> statement-breakpoint
CREATE UNIQUE INDEX `txn_rawhash_idx` ON `transactions` (`rawHash`);--> statement-breakpoint
CREATE UNIQUE INDEX `txn_legacy_idx` ON `transactions` (`legacyId`);