-- CATAPULT's two databases and their user, in the cmi5 test harness's MySQL (stage 4D).
-- Test-only credentials, for a container that listens only inside Docker's network.
CREATE DATABASE IF NOT EXISTS catapult_player CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS catapult_cts CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'catapult'@'%' IDENTIFIED WITH mysql_native_password BY 'quartz';
GRANT ALL PRIVILEGES ON catapult_player.* TO 'catapult'@'%';
GRANT ALL PRIVILEGES ON catapult_cts.* TO 'catapult'@'%';
FLUSH PRIVILEGES;
