-- For MySQL 8 and MariaDB. The site runs new files in this folder by itself when it starts.
-- Times called *_at are milliseconds since 1970. course_dates.starts_on is Cairo local time.

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  phone VARCHAR(60) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(10) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  created_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  expires_at BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  expires_at BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- Slows down password guessing. Names are hashed; rows are removed after an hour.
CREATE TABLE IF NOT EXISTS attempts (
  name CHAR(64) NOT NULL,
  tried_at BIGINT NOT NULL,
  INDEX attempts_name (name, tried_at),
  INDEX attempts_time (tried_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS courses (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(80) NOT NULL UNIQUE,
  title VARCHAR(120) NOT NULL,
  summary VARCHAR(600) NOT NULL,
  sessions VARCHAR(60) NOT NULL DEFAULT '',
  length VARCHAR(60) NOT NULL DEFAULT '',
  note VARCHAR(60) NOT NULL DEFAULT '',
  kind VARCHAR(10) NOT NULL DEFAULT 'course' CHECK (kind IN ('course', 'tutorial')),
  free TINYINT NOT NULL DEFAULT 0 CHECK (free IN (0, 1)),
  price_egp INT CHECK (price_egp > 0),
  published TINYINT NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  position INT NOT NULL DEFAULT 0,
  CHECK (kind = 'course' OR free = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS course_dates (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id INT UNSIGNED NOT NULL,
  starts_on CHAR(16) NOT NULL,
  mode VARCHAR(10) NOT NULL CHECK (mode IN ('online', 'offline')),
  place VARCHAR(300) NOT NULL DEFAULT '',
  join_link VARCHAR(500) NOT NULL DEFAULT '',
  seats INT NOT NULL CHECK (seats > 0),
  open TINYINT NOT NULL DEFAULT 1 CHECK (open IN (0, 1)),
  INDEX course_dates_course (course_id, starts_on),
  FOREIGN KEY (course_id) REFERENCES courses (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS lessons (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  course_id INT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  provider VARCHAR(10) NOT NULL CHECK (provider IN ('youtube', 'stream')),
  video_id VARCHAR(64) NOT NULL,
  free TINYINT NOT NULL DEFAULT 0 CHECK (free IN (0, 1)),
  published TINYINT NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  position INT NOT NULL DEFAULT 0,
  INDEX lessons_course (course_id, position),
  FOREIGN KEY (course_id) REFERENCES courses (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- date_id is empty when a student buys the recorded lessons only.
-- active_date lets a student hold one active order for each course date.
CREATE TABLE IF NOT EXISTS orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  user_id INT UNSIGNED NOT NULL,
  course_id INT UNSIGNED NOT NULL,
  date_id INT UNSIGNED,
  amount_egp INT NOT NULL,
  status VARCHAR(10) NOT NULL CHECK (status IN ('waiting', 'reported', 'confirmed', 'rejected', 'cancelled')),
  payment_ref VARCHAR(80) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  hold_until BIGINT NOT NULL,
  decided_at BIGINT,
  active_date INT UNSIGNED GENERATED ALWAYS AS
    (CASE WHEN status IN ('waiting', 'reported', 'confirmed') THEN ifnull(date_id, 0) END) VIRTUAL,
  UNIQUE INDEX orders_one_active (user_id, course_id, active_date),
  INDEX orders_date (date_id),
  FOREIGN KEY (user_id) REFERENCES users (id),
  FOREIGN KEY (course_id) REFERENCES courses (id),
  FOREIGN KEY (date_id) REFERENCES course_dates (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS settings (
  name VARCHAR(40) PRIMARY KEY,
  value VARCHAR(500) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- The three courses from the approved design. Prices stay empty until Bassem sets them.
INSERT INTO courses (slug, title, summary, sessions, length, note, published, position) VALUES
  ('email-authentication-workshop', 'Email authentication workshop', 'For IT admins. Read your own records, find who sends on your behalf, and move safely to a strict policy.', 'One session', '3 hours', '', 1, 1),
  ('firewall-and-vpn-administration', 'Firewall and VPN administration in practice', 'For junior engineers. Build policies, connect two sites, read the logs, and plan an upgrade with a way back.', 'Six sessions', '2 hours each', '', 1, 2),
  ('noc-engineer-skills', 'NOC engineer skills', 'For graduates and helpdesk staff. Watch a network, judge what matters, and write a handover people can use.', 'Four sessions', '2 hours each', 'Coming later', 1, 3);
