-- Profile match counters from the matches recorded before progression: finished human
-- matches only (won or lost, not practice, at least two people), for accounts only.
UPDATE `profile` SET
	`matches_played` = (
		SELECT count(*) FROM `match_player` AS mp
		JOIN `match` AS m ON m.`id` = mp.`match_id`
		WHERE mp.`user_id` = `profile`.`user_id` AND mp.`is_bot` = 0
			AND mp.`result` IN ('won', 'lost') AND m.`kind` != 'practice'
			AND (SELECT count(*) FROM `match_player` AS o
				WHERE o.`match_id` = m.`id` AND o.`is_bot` = 0 AND o.`user_id` IS NOT NULL) >= 2
	),
	`wins` = (
		SELECT count(*) FROM `match_player` AS mp
		JOIN `match` AS m ON m.`id` = mp.`match_id`
		WHERE mp.`user_id` = `profile`.`user_id` AND mp.`is_bot` = 0
			AND mp.`result` = 'won' AND m.`kind` != 'practice'
			AND (SELECT count(*) FROM `match_player` AS o
				WHERE o.`match_id` = m.`id` AND o.`is_bot` = 0 AND o.`user_id` IS NOT NULL) >= 2
	)
WHERE `user_id` IN (SELECT `id` FROM `user` WHERE `is_anonymous` IS NOT 1);
