-- Sessions no longer keep the raw IP address or browser string; clear the stored ones.
UPDATE `session` SET `ip_address` = NULL, `user_agent` = NULL;
