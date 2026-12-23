-- Client support: who may open tickets, the tickets, their messages and files.
-- A client is a normal account with a row in this table. The admin sets the package and opens it.
CREATE TABLE IF NOT EXISTS clients (
  user_id INT UNSIGNED PRIMARY KEY,
  company VARCHAR(160) NOT NULL,
  package VARCHAR(20) CHECK (package IN ('noc', 'essential', 'professional', 'enterprise')),
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'paused')),
  created_at BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS tickets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  subject VARCHAR(160) NOT NULL,
  priority CHAR(2) NOT NULL CHECK (priority IN ('P1', 'P2', 'P3')),
  package VARCHAR(20) NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'working', 'waiting', 'resolved', 'closed')),
  team_emailed TINYINT NOT NULL DEFAULT 0 CHECK (team_emailed IN (0, 1)),
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  INDEX tickets_user (user_id, updated_at),
  FOREIGN KEY (user_id) REFERENCES clients (user_id)
) ENGINE=InnoDB AUTO_INCREMENT=1001 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS ticket_messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT UNSIGNED NOT NULL,
  author_id INT UNSIGNED NOT NULL,
  body TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  INDEX ticket_messages_ticket (ticket_id, id),
  FOREIGN KEY (ticket_id) REFERENCES tickets (id),
  FOREIGN KEY (author_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS ticket_files (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  message_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  size INT UNSIGNED NOT NULL,
  content MEDIUMBLOB NOT NULL,
  INDEX ticket_files_message (message_id),
  FOREIGN KEY (message_id) REFERENCES ticket_messages (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
