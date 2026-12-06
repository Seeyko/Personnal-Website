-- Same tables as the old Postgres database (backend/services/database.go).
-- Timestamps are ISO 8601 strings in UTC.
CREATE TABLE IF NOT EXISTS share_links (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  token      TEXT UNIQUE NOT NULL,
  slug       TEXT NOT NULL,
  label      TEXT NOT NULL DEFAULT '',
  max_uses   INTEGER,
  use_count  INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  revoked    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_share_links_slug ON share_links(slug);

CREATE TABLE IF NOT EXISTS access_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  slug          TEXT NOT NULL,
  access_method TEXT NOT NULL,
  share_link_id INTEGER,
  visitor_hash  TEXT NOT NULL,
  referrer      TEXT DEFAULT '',
  user_agent    TEXT DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_access_log_slug ON access_log(slug);
CREATE INDEX IF NOT EXISTS idx_access_log_created_at ON access_log(created_at);

-- Replaces the in-memory rate limiter of the Go backend (unlock and admin).
CREATE TABLE IF NOT EXISTS rate_limits (
  key           TEXT PRIMARY KEY,
  count         INTEGER NOT NULL,
  first_attempt INTEGER NOT NULL, -- ms since epoch
  last_attempt  INTEGER NOT NULL,
  locked_until  INTEGER           -- ms since epoch, NULL when not locked
);
