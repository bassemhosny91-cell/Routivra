-- The password of the support mailbox, set in the admin console. It is encrypted with the site's key, which is not in this database.
CREATE TABLE IF NOT EXISTS mail_password (
  id TINYINT UNSIGNED PRIMARY KEY,
  sealed VARCHAR(1500) NOT NULL,
  saved_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
