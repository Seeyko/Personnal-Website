-- Resend inbound webhook events already forwarded (Resend retries deliveries; forward each mail once).
CREATE TABLE IF NOT EXISTS mail_forwards (
  event_id TEXT PRIMARY KEY,
  email_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
