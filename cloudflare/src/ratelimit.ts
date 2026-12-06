// Port of backend/services/ratelimit, kept in D1 so it holds across isolates.
// Unlike the Go version, failures are counted apart from the per-minute window:
// in Go the window reset every minute, so the lockout threshold was never reached.
export interface LimitConfig {
  maxPerMinute: number;
  lockoutThreshold: number;
  lockoutMs: number;
}

export const UNLOCK_LIMIT: LimitConfig = { maxPerMinute: 5, lockoutThreshold: 10, lockoutMs: 15 * 60_000 };
export const ADMIN_LIMIT: LimitConfig = { maxPerMinute: 3, lockoutThreshold: 5, lockoutMs: 30 * 60_000 };

/** Failures older than this are forgotten. */
const FAILURE_MEMORY_MS = 60 * 60_000;

interface Row {
  count: number; // attempts in the current 1-minute window
  first_attempt: number; // start of that window
  last_attempt: number;
  locked_until: number | null;
  failures: number; // failures since the last success (within FAILURE_MEMORY_MS)
}

export type Check = { allowed: true } | { allowed: false; retryAfterMs: number; reason: 'locked_out' | 'rate_limit_exceeded' };

const get = (db: D1Database, key: string) =>
  db.prepare('SELECT count, first_attempt, last_attempt, locked_until, failures FROM rate_limits WHERE key = ?').bind(key).first<Row>();

export async function checkRequest(db: D1Database, key: string, cfg: LimitConfig): Promise<Check> {
  const r = await get(db, key);
  const now = Date.now();
  if (!r) return { allowed: true };
  if (r.locked_until && now < r.locked_until) return { allowed: false, retryAfterMs: r.locked_until - now, reason: 'locked_out' };
  if (now - r.first_attempt < 60_000 && r.count >= cfg.maxPerMinute) {
    return { allowed: false, retryAfterMs: 60_000 - (now - r.first_attempt), reason: 'rate_limit_exceeded' };
  }
  return { allowed: true };
}

/** Records a failure; returns the failure count and whether it locked the key. */
export async function recordFailure(db: D1Database, key: string, cfg: LimitConfig): Promise<{ count: number; locked: boolean }> {
  const now = Date.now();
  const r = await get(db, key);
  const lockExpired = r?.locked_until != null && now >= r.locked_until;
  const stale = !r || now - r.last_attempt > FAILURE_MEMORY_MS || lockExpired;
  const failures = stale ? 1 : r!.failures + 1;
  const newWindow = !r || now - r.first_attempt > 60_000;
  const count = newWindow ? 1 : r!.count + 1;
  const firstAttempt = newWindow ? now : r!.first_attempt;
  const locked = failures >= cfg.lockoutThreshold;
  const lockedUntil = locked ? now + cfg.lockoutMs : lockExpired ? null : (r?.locked_until ?? null);
  await db
    .prepare('INSERT OR REPLACE INTO rate_limits (key, count, first_attempt, last_attempt, locked_until, failures) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(key, count, firstAttempt, now, lockedUntil, locked ? 0 : failures)
    .run();
  return { count: failures, locked };
}

export async function recordSuccess(db: D1Database, key: string): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run();
}

/** Go-like duration string for Retry-After / retryAfter ("59.5s", "14m59s"). */
export function goDuration(ms: number): string {
  const s = ms / 1000;
  if (s < 60) return `${+s.toFixed(3)}s`;
  const m = Math.floor(s / 60);
  return `${m}m${+(s - m * 60).toFixed(3)}s`;
}
