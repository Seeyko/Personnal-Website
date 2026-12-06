// Port of backend/services/ratelimit, kept in D1 so it holds across isolates.
export interface LimitConfig {
  maxPerMinute: number;
  lockoutThreshold: number;
  lockoutMs: number;
}

export const UNLOCK_LIMIT: LimitConfig = { maxPerMinute: 5, lockoutThreshold: 10, lockoutMs: 15 * 60_000 };
export const ADMIN_LIMIT: LimitConfig = { maxPerMinute: 3, lockoutThreshold: 5, lockoutMs: 30 * 60_000 };

interface Row {
  count: number;
  first_attempt: number;
  last_attempt: number;
  locked_until: number | null;
}

export type Check = { allowed: true } | { allowed: false; retryAfterMs: number; reason: 'locked_out' | 'rate_limit_exceeded' };

export async function checkRequest(db: D1Database, key: string, cfg: LimitConfig): Promise<Check> {
  const r = await db.prepare('SELECT count, first_attempt, last_attempt, locked_until FROM rate_limits WHERE key = ?').bind(key).first<Row>();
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
  const r = await db.prepare('SELECT count, first_attempt, last_attempt, locked_until FROM rate_limits WHERE key = ?').bind(key).first<Row>();
  if (!r || now - r.first_attempt > 60_000) {
    await db
      .prepare('INSERT OR REPLACE INTO rate_limits (key, count, first_attempt, last_attempt, locked_until) VALUES (?, 1, ?, ?, NULL)')
      .bind(key, now, now)
      .run();
    return { count: 1, locked: false };
  }
  const count = r.count + 1;
  const locked = count >= cfg.lockoutThreshold;
  await db
    .prepare('UPDATE rate_limits SET count = ?, last_attempt = ?, locked_until = ? WHERE key = ?')
    .bind(count, now, locked ? now + cfg.lockoutMs : r.locked_until, key)
    .run();
  return { count, locked };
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
