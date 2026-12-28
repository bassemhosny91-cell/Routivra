-- Website and email services: the packages the admin edits, who has which, and requests from visitors.
CREATE TABLE IF NOT EXISTS service_packages (
  id VARCHAR(20) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'EGP')),
  once_price INT UNSIGNED,
  month_price INT UNSIGNED,
  mailboxes INT UNSIGNED,
  storage_gb INT UNSIGNED,
  published TINYINT NOT NULL DEFAULT 1 CHECK (published IN (0, 1)),
  position INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT IGNORE INTO service_packages (id, name, position) VALUES
  ('web-build', 'Creation and delivery', 1),
  ('web-l1', 'Website with L1 support', 2),
  ('web-l2', 'Website with L2 support', 3),
  ('web-l3', 'Website with L3 support', 4),
  ('web-security', 'Website protection (cloud WAF)', 5),
  ('email-1', 'Email Starter', 6),
  ('email-2', 'Email Business', 7),
  ('email-3', 'Email Advanced', 8),
  ('email-4', 'Email Enterprise', 9),
  ('email-security', 'Email security', 10);

-- The network package stays in clients.package. This adds website and email support.
CREATE TABLE IF NOT EXISTS client_services (
  user_id INT UNSIGNED NOT NULL,
  service VARCHAR(10) NOT NULL CHECK (service IN ('web', 'email')),
  package VARCHAR(20) NOT NULL,
  PRIMARY KEY (user_id, service),
  FOREIGN KEY (user_id) REFERENCES clients (user_id),
  FOREIGN KEY (package) REFERENCES service_packages (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS service_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  company VARCHAR(160) NOT NULL,
  email VARCHAR(254) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  -- What was asked for, as names, so later changes to a package do not change an old request.
  wanted VARCHAR(400) NOT NULL,
  domain_choice VARCHAR(10) NOT NULL CHECK (domain_choice IN ('new', 'have', 'unsure')),
  domain_name VARCHAR(253) NOT NULL,
  notes TEXT NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'won', 'closed')),
  team_emailed TINYINT NOT NULL DEFAULT 0 CHECK (team_emailed IN (0, 1)),
  created_at BIGINT NOT NULL
) ENGINE=InnoDB AUTO_INCREMENT=1001 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
