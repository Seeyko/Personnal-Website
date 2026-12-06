-- Failures counted apart from the per-minute window, so the lockout can trigger.
ALTER TABLE rate_limits ADD COLUMN failures INTEGER NOT NULL DEFAULT 0;
