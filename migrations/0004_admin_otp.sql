-- One-time codes for the admin login. The secret is encrypted with OTP_KEY, which is not in this database.
-- To reset it after losing the phone and the backup codes: DELETE FROM admin_otp;
CREATE TABLE IF NOT EXISTS admin_otp (
  user_id INT UNSIGNED PRIMARY KEY,
  secret VARCHAR(200) NOT NULL,
  last_step BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Only fingerprints. Each row is deleted when its code is used.
CREATE TABLE IF NOT EXISTS backup_codes (
  code_hash CHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  FOREIGN KEY (user_id) REFERENCES admin_otp (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- The password was right and the code is still to come. A secret here belongs to a phone that is being connected.
CREATE TABLE IF NOT EXISTS login_steps (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  secret VARCHAR(200) NULL,
  expires_at BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
