-- Payment for services: bills with a private link, and prices for the managed network plans.
-- A bill is made when a visitor orders a package with a price, or by the admin.
CREATE TABLE IF NOT EXISTS bills (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- The secret part of the bill's link. Whoever has the link can see and pay the bill.
  token CHAR(32) NOT NULL UNIQUE,
  request_id INT UNSIGNED,
  name VARCHAR(100) NOT NULL,
  company VARCHAR(160) NOT NULL DEFAULT '',
  email VARCHAR(254) NOT NULL,
  details VARCHAR(1000) NOT NULL,
  currency CHAR(3) NOT NULL CHECK (currency IN ('USD', 'EGP')),
  amount INT UNSIGNED NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'reported', 'paid', 'cancelled')),
  payment_ref VARCHAR(80) NOT NULL DEFAULT '',
  -- 1 when the emails about the payment were sent.
  told TINYINT NOT NULL DEFAULT 0 CHECK (told IN (0, 1)),
  created_at BIGINT NOT NULL,
  paid_at BIGINT,
  FOREIGN KEY (request_id) REFERENCES service_requests (id) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=1001 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

INSERT IGNORE INTO service_packages (id, name, position) VALUES
  ('network-noc', 'NOC only', 11),
  ('network-essential', 'Essential', 12),
  ('network-professional', 'Professional', 13),
  ('network-enterprise', 'Enterprise', 14);

-- What a price covers, such as a number of devices.
ALTER TABLE service_packages ADD COLUMN covers VARCHAR(160) NOT NULL DEFAULT '';

ALTER TABLE service_requests ADD COLUMN kind VARCHAR(10) NOT NULL DEFAULT 'hosting' CHECK (kind IN ('hosting', 'network'));

-- A payment belongs to a booking or to a bill. For a bill, amount_egp is in the bill's own currency.
ALTER TABLE card_payments
  MODIFY COLUMN order_id INT UNSIGNED NULL,
  ADD COLUMN bill_id INT UNSIGNED NULL,
  ADD COLUMN currency CHAR(3) NOT NULL DEFAULT 'EGP',
  ADD INDEX card_payments_bill (bill_id),
  ADD FOREIGN KEY (bill_id) REFERENCES bills (id);
