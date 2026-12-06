import type { Env } from './env';
import { capture } from './posthog';

export interface ShareLink {
  id: number;
  token: string;
  slug: string;
  label: string;
  maxUses: number | null;
  useCount: number;
  expiresAt: string | null;
  revoked: boolean;
  createdAt: string;
  revokedAt?: string;
  url?: string;
}

interface ShareLinkRow {
  id: number;
  token: string;
  slug: string;
  label: string;
  max_uses: number | null;
  use_count: number;
  expires_at: string | null;
  revoked: number;
  created_at: string;
  revoked_at: string | null;
}

const COLS = 'id, token, slug, label, max_uses, use_count, expires_at, revoked, created_at, revoked_at';

function toLink(r: ShareLinkRow): ShareLink {
  const l: ShareLink = {
    id: r.id,
    token: r.token,
    slug: r.slug,
    label: r.label,
    maxUses: r.max_uses,
    useCount: r.use_count,
    expiresAt: r.expires_at,
    revoked: Boolean(r.revoked),
    createdAt: r.created_at,
  };
  if (r.revoked_at) l.revokedAt = r.revoked_at;
  return l;
}

/** 128-bit token, base64url without padding (22 chars), like the Go backend. */
function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function createLink(db: D1Database, slug: string, label: string, maxUses: number | null, expiresAt: Date | null): Promise<ShareLink> {
  const row = await db
    .prepare(`INSERT INTO share_links (token, slug, label, max_uses, expires_at) VALUES (?, ?, ?, ?, ?) RETURNING ${COLS}`)
    .bind(newToken(), slug, label, maxUses, expiresAt ? expiresAt.toISOString() : null)
    .first<ShareLinkRow>();
  return toLink(row!);
}

/** Validates a share token and counts one use. Returns null when unusable. */
export async function validateShareToken(db: D1Database, token: string): Promise<ShareLink | null> {
  const row = await db.prepare(`SELECT ${COLS} FROM share_links WHERE token = ?`).bind(token).first<ShareLinkRow>();
  if (!row) return null;
  const link = toLink(row);
  if (link.revoked) return null;
  if (link.expiresAt && Date.now() > Date.parse(link.expiresAt)) return null;
  if (link.maxUses !== null && link.useCount >= link.maxUses) return null;
  await db.prepare('UPDATE share_links SET use_count = use_count + 1 WHERE id = ?').bind(link.id).run();
  link.useCount++;
  return link;
}

export async function linksForSlug(db: D1Database, slug: string): Promise<ShareLink[]> {
  const { results } = await db.prepare(`SELECT ${COLS} FROM share_links WHERE slug = ? ORDER BY created_at DESC`).bind(slug).all<ShareLinkRow>();
  return results.map(toLink);
}

export async function allLinks(db: D1Database): Promise<ShareLink[]> {
  const { results } = await db.prepare(`SELECT ${COLS} FROM share_links ORDER BY created_at DESC`).all<ShareLinkRow>();
  return results.map(toLink);
}

export async function revokeLink(db: D1Database, id: number): Promise<boolean> {
  const r = await db.prepare('UPDATE share_links SET revoked = 1, revoked_at = ? WHERE id = ?').bind(new Date().toISOString(), id).run();
  return (r.meta.changes ?? 0) > 0;
}

// --- access log ---

export async function hashVisitor(ip: string, ua: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|${ua}`)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

export function logAccess(
  env: Env,
  ctx: ExecutionContext,
  slug: string,
  method: string,
  link: ShareLink | null,
  visitorHash: string,
  referrer: string,
  userAgent: string,
): void {
  ctx.waitUntil(
    env.DB.prepare('INSERT INTO access_log (slug, access_method, share_link_id, visitor_hash, referrer, user_agent) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(slug, method, link?.id ?? null, visitorHash, referrer, userAgent)
      .run()
      .then(
        () => undefined,
        (e) => console.error('access_log insert failed', e),
      ),
  );
  const props: Record<string, unknown> = { slug, access_method: method, referrer };
  if (link) {
    props.share_link_id = link.id;
    props.share_link_label = link.label;
  }
  capture(env, ctx, visitorHash, 'article_viewed', props);
}

export interface ArticleStats {
  slug: string;
  totalViews: number;
  uniqueVisitors: number;
  viewsByMethod: Record<string, number>;
  viewsByLink: { linkId: number; label: string; views: number; unique: number }[] | null;
  dailyViews: { date: string; views: number }[] | null;
}

export async function articleStats(db: D1Database, slug: string): Promise<ArticleStats> {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const [totals, methods, links, days] = await db.batch([
    db.prepare('SELECT COUNT(*) AS total, COUNT(DISTINCT visitor_hash) AS uniq FROM access_log WHERE slug = ?').bind(slug),
    db.prepare('SELECT access_method AS m, COUNT(*) AS n FROM access_log WHERE slug = ? GROUP BY access_method').bind(slug),
    db
      .prepare(
        `SELECT al.share_link_id AS linkId, COUNT(*) AS views, COUNT(DISTINCT al.visitor_hash) AS uniq, COALESCE(sl.label, '') AS label
         FROM access_log al LEFT JOIN share_links sl ON al.share_link_id = sl.id
         WHERE al.slug = ? AND al.share_link_id IS NOT NULL GROUP BY al.share_link_id, sl.label`,
      )
      .bind(slug),
    db
      .prepare('SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS views FROM access_log WHERE slug = ? AND created_at >= ? GROUP BY date ORDER BY date')
      .bind(slug, since),
  ]);
  const t = (totals.results[0] ?? { total: 0, uniq: 0 }) as { total: number; uniq: number };
  const viewsByMethod: Record<string, number> = {};
  for (const r of methods.results as { m: string; n: number }[]) viewsByMethod[r.m] = r.n;
  const lr = links.results as { linkId: number; views: number; uniq: number; label: string }[];
  const dr = days.results as { date: string; views: number }[];
  return {
    slug,
    totalViews: t.total,
    uniqueVisitors: t.uniq,
    viewsByMethod,
    viewsByLink: lr.length ? lr.map((r) => ({ linkId: r.linkId, label: r.label, views: r.views, unique: r.uniq })) : null,
    dailyViews: dr.length ? dr : null,
  };
}
