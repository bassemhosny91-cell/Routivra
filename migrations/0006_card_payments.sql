-- Online payment through XPay. The keys are set in the admin console and encrypted with the site's key, which is not in this database.
CREATE TABLE IF NOT EXISTS xpay_settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  api_url VARCHAR(300) NOT NULL,
  sealed VARCHAR(1500) NOT NULL,
  live TINYINT NOT NULL CHECK (live IN (0, 1)),
  enabled TINYINT NOT NULL CHECK (enabled IN (0, 1)),
  saved_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- One row for each payment page that XPay opened for a booking. No card details are kept, because the site never sees them.
-- new: asked for. open: can be paid. pending: chosen a way to pay later. ended: expired, cancelled or refused.
-- attention says why the admin has to look at a payment.
CREATE TABLE IF NOT EXISTS card_payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL,
  live TINYINT NOT NULL CHECK (live IN (0, 1)),
  request_key CHAR(36) NOT NULL UNIQUE,
  session_id VARCHAR(200) UNIQUE,
  url VARCHAR(1000) NOT NULL DEFAULT '',
  payment_intent VARCHAR(200) NOT NULL DEFAULT '',
  amount_egp INT NOT NULL,
  status VARCHAR(10) NOT NULL CHECK (status IN ('new', 'open', 'pending', 'paid', 'ended')),
  attention VARCHAR(10) NOT NULL DEFAULT '' CHECK (attention IN ('', 'amount', 'twice', 'closed', 'test')),
  created_at BIGINT NOT NULL,
  paid_at BIGINT,
  INDEX card_payments_order (order_id),
  FOREIGN KEY (order_id) REFERENCES orders (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
