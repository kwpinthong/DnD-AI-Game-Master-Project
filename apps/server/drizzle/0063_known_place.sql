CREATE TABLE `known_place` (
	`game_id` text NOT NULL,
	`member_id` text NOT NULL,
	`location_id` text NOT NULL,
	`first_at` integer NOT NULL,
	PRIMARY KEY(`member_id`, `location_id`),
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT OR IGNORE INTO `known_place` (`game_id`, `member_id`, `location_id`, `first_at`)
SELECT `game_id`, `member_id`, `spawn_location_id`, `updated_at` FROM `character_presence`
WHERE `spawn_location_id` IS NOT NULL AND `spawn_location_id` <> '~astral';
--> statement-breakpoint
INSERT OR IGNORE INTO `known_place` (`game_id`, `member_id`, `location_id`, `first_at`)
SELECT `game_id`, `member_id`, `location_id`, `updated_at` FROM `character_presence`
WHERE `location_id` <> '~astral';
