ALTER TABLE `transactions` ADD `forWhom` text;--> statement-breakpoint
ALTER TABLE `transactions` ADD `taggedAt` text;--> statement-breakpoint
-- Hand-added backfill: entries from before Quick tag count as handled (never asked about), and the three
-- v15 food categories already say who the food was for.
UPDATE `transactions` SET `taggedAt` = `updatedAt` WHERE `taggedAt` IS NULL;--> statement-breakpoint
UPDATE `transactions` SET `forWhom` = 'self' WHERE `categoryId` = 'cat_food_self' AND `forWhom` IS NULL;--> statement-breakpoint
UPDATE `transactions` SET `forWhom` = 'family' WHERE `categoryId` = 'cat_food_family' AND `forWhom` IS NULL;--> statement-breakpoint
UPDATE `transactions` SET `forWhom` = 'friends' WHERE `categoryId` = 'cat_food_friends' AND `forWhom` IS NULL;
