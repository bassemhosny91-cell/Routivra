-- Times called *_at are milliseconds since 1970. course_dates.starts_on is Cairo local time.

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- Slows down password guessing. Keys are hashed; rows are removed after an hour.
CREATE TABLE attempts (key TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX attempts_key ON attempts (key, at);

CREATE TABLE courses (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  sessions TEXT NOT NULL DEFAULT '',
  length TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'course' CHECK (kind IN ('course', 'tutorial')),
  free INTEGER NOT NULL DEFAULT 0 CHECK (free IN (0, 1)),
  price_egp INTEGER CHECK (price_egp > 0),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  position INTEGER NOT NULL DEFAULT 0,
  CHECK (kind = 'course' OR free = 1)
);

CREATE TABLE course_dates (
  id INTEGER PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses (id),
  starts_on TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('online', 'offline')),
  place TEXT NOT NULL DEFAULT '',
  join_link TEXT NOT NULL DEFAULT '',
  seats INTEGER NOT NULL CHECK (seats > 0),
  open INTEGER NOT NULL DEFAULT 1 CHECK (open IN (0, 1))
);
CREATE INDEX course_dates_course ON course_dates (course_id, starts_on);

CREATE TABLE lessons (
  id INTEGER PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses (id),
  title TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('youtube', 'stream')),
  video_id TEXT NOT NULL,
  free INTEGER NOT NULL DEFAULT 0 CHECK (free IN (0, 1)),
  published INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX lessons_course ON lessons (course_id, position);

-- date_id is empty when a student buys the recorded lessons only.
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users (id),
  course_id INTEGER NOT NULL REFERENCES courses (id),
  date_id INTEGER REFERENCES course_dates (id),
  amount_egp INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'reported', 'confirmed', 'rejected', 'cancelled')),
  payment_ref TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  hold_until INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE UNIQUE INDEX orders_one_active ON orders (user_id, course_id, ifnull(date_id, 0))
  WHERE status IN ('waiting', 'reported', 'confirmed');
CREATE INDEX orders_date ON orders (date_id);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- The three courses from the approved design. Prices stay empty until Bassem sets them.
INSERT INTO courses (slug, title, summary, sessions, length, note, published, position) VALUES
  ('email-authentication-workshop', 'Email authentication workshop', 'For IT admins. Read your own records, find who sends on your behalf, and move safely to a strict policy.', 'One session', '3 hours', '', 1, 1),
  ('firewall-and-vpn-administration', 'Firewall and VPN administration in practice', 'For junior engineers. Build policies, connect two sites, read the logs, and plan an upgrade with a way back.', 'Six sessions', '2 hours each', '', 1, 2),
  ('noc-engineer-skills', 'NOC engineer skills', 'For graduates and helpdesk staff. Watch a network, judge what matters, and write a handover people can use.', 'Four sessions', '2 hours each', 'Coming later', 1, 3);
