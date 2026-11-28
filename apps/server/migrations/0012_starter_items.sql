-- The free default items for every existing account; new accounts get them at sign-in.
INSERT OR IGNORE INTO `owned_item` (`user_id`, `item_id`, `source`, `acquired_at`)
SELECT `user`.`id`, `items`.`id`, 'free', CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM `user`
CROSS JOIN (SELECT 'back-classic' AS `id` UNION ALL SELECT 'frame-copper') AS `items`
WHERE `user`.`is_anonymous` IS NOT 1;
