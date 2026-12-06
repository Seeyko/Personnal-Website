// /api routes: articles, unlock, refresh, admin (port of handlers/articles.go and handlers/admin.go).
import bcrypt from 'bcryptjs';
import { getAllArticles, getArticle, getPublicArticles, toApi } from './articles';
import { allLinks, articleStats, createLink, hashVisitor, linksForSlug, logAccess, revokeLink, validateShareToken } from './db';
import { clientIP, json, type Env } from './env';
import { generateToken, rfc3339, validateToken } from './jwt';
import { capture } from './posthog';
import { ADMIN_LIMIT, UNLOCK_LIMIT, checkRequest, goDuration, recordFailure, recordSuccess } from './ratelimit';

const VALID_SLUG = /^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/;
const IMAGE_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

export function listArticles(url: URL): Response {
  const p = parseInt(url.searchParams.get('page') || '', 10);
  const page = p >= 1 ? p : 1;
  const lang = url.searchParams.get('lang') || 'fr';
  const { items, pagination } = getPublicArticles(page, 10, lang);
  return json({ articles: items.map((a) => toApi(a, false)), pagination });
}

export async function getArticleHandler(req: Request, env: Env, ctx: ExecutionContext, slug: string): Promise<Response> {
  const url = new URL(req.url);
  slug = slug.replace(/\/$/, '');
  const lang = url.searchParams.get('lang') || 'fr';
  const article = getArticle(slug, lang);
  if (!article) return json({ error: 'Article not found' }, 404);

  const ua = req.headers.get('User-Agent') || '';
  const referrer = req.headers.get('Referer') || '';
  const visitorHash = await hashVisitor(clientIP(req), ua);
  const shareToken = url.searchParams.get('token');
  const full = () => json({ article: toApi(article, true) });

  switch (article.visibility) {
    case 'public': {
      let link = null;
      if (shareToken) {
        const l = await validateShareToken(env.DB, shareToken);
        if (l && l.slug === slug) link = l;
      }
      logAccess(env, ctx, slug, link ? 'share_link' : 'public', link, visitorHash, referrer, ua);
      return full();
    }
    case 'shared': {
      if (!shareToken) return json({ error: 'access_denied' }, 403);
      const link = await validateShareToken(env.DB, shareToken);
      if (!link || link.slug !== slug) return json({ error: 'invalid_token' }, 403);
      logAccess(env, ctx, slug, 'share_link', link, visitorHash, referrer, ua);
      return full();
    }
    case 'password': {
      if (shareToken) {
        const link = await validateShareToken(env.DB, shareToken);
        if (link && link.slug === slug) {
          logAccess(env, ctx, slug, 'share_link', link, visitorHash, referrer, ua);
          return full();
        }
      }
      const meta = { article: { ...toApi(article, false), private: true }, requiresPassword: true };
      const auth = req.headers.get('Authorization') || '';
      if (!auth.startsWith('Bearer ')) return json(meta);
      if (!(await validateToken(env.JWT_SECRET, auth.slice(7), slug))) return json(meta, 401);
      logAccess(env, ctx, slug, 'password', null, visitorHash, referrer, ua);
      return full();
    }
    default:
      // Unknown visibility (typo in the front matter): deny rather than publish.
      return json({ error: 'access_denied' }, 403);
  }
}

export async function serveImage(req: Request, env: Env, slug: string, filename: string): Promise<Response> {
  slug = slug.replace(/\/$/, '');
  filename = filename.split('/').pop() || '';
  if (!VALID_SLUG.test(slug) || !filename || filename.startsWith('.') || filename.includes('\\')) return new Response('404 page not found\n', { status: 404 });
  const res = await env.ASSETS.fetch(new Request(new URL(`/__articles/${slug}/${encodeURIComponent(filename)}`, req.url), { headers: req.headers }));
  if (!res.ok && res.status !== 304) return new Response('404 page not found\n', { status: 404 });
  const headers = new Headers(res.headers);
  const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase();
  if (IMAGE_TYPES[ext]) headers.set('Content-Type', IMAGE_TYPES[ext]);
  headers.set('Cache-Control', 'public, max-age=31536000');
  return new Response(res.body, { status: res.status, headers });
}

export async function unlockArticle(req: Request, env: Env, ctx: ExecutionContext, slug: string): Promise<Response> {
  slug = slug.replace(/\/$/, '');
  const ip = clientIP(req);
  const key = `unlock:${ip}:${slug}`;

  const check = await checkRequest(env.DB, key, UNLOCK_LIMIT);
  if (!check.allowed) {
    const retry = goDuration(check.retryAfterMs);
    const headers = { 'Retry-After': retry };
    return check.reason === 'locked_out'
      ? json({ error: 'account_locked', message: 'Too many failed attempts. Try again later.', retryAfter: retry }, 403, headers)
      : json({ error: 'rate_limit_exceeded', message: 'Too many requests. Please slow down.', retryAfter: retry }, 429, headers);
  }

  const lang = new URL(req.url).searchParams.get('lang') || 'fr';
  const visitorHash = await hashVisitor(ip, req.headers.get('User-Agent') || '');
  const article = getArticle(slug, lang);
  if (!article) return json({ error: 'Article not found' }, 404);
  if (article.visibility !== 'password') return json({ error: 'Article is not password-protected' }, 400);
  if (!article.passwordHash) return json({ error: 'Article has no password configured' }, 500);

  let password: unknown;
  try {
    password = ((await req.json()) as { password?: unknown }).password;
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  const ok = typeof password === 'string' && (await bcrypt.compare(password, article.passwordHash));
  capture(env, ctx, visitorHash, 'password_attempt', { slug, success: ok });
  if (!ok) {
    await recordFailure(env.DB, key, UNLOCK_LIMIT);
    return json({ error: 'Invalid password' }, 401);
  }
  await recordSuccess(env.DB, key);
  const hours = parseFloat(env.JWT_EXPIRATION_HOURS || '') || 1;
  const { token, expiresAt } = await generateToken(env.JWT_SECRET, slug, hours);
  return json({ token, expiresAt: rfc3339(expiresAt) });
}

/** Articles are bundled at build time: there is no cache to refresh any more. */
export function refreshCache(): Response {
  return json({ status: 'cache refreshed' });
}

// --- admin ---

const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function unauthorized(): Promise<Response> {
  await sleep(200);
  return json({ error: 'unauthorized' }, 401, SECURITY_HEADERS);
}

/** Returns null when the request may go on, or the 401 to send. */
async function adminAuth(req: Request, env: Env): Promise<Response | null> {
  const ip = clientIP(req);
  const allowed = (env.ADMIN_ALLOWED_IPS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowed.length && !allowed.includes(ip)) return unauthorized();
  const key = `admin:${ip}`;
  if (!(await checkRequest(env.DB, key, ADMIN_LIMIT)).allowed) return unauthorized();
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !env.ADMIN_API_KEY || !timingSafeEqual(auth.slice(7), env.ADMIN_API_KEY)) {
    await recordFailure(env.DB, key, ADMIN_LIMIT);
    return unauthorized();
  }
  await recordSuccess(env.DB, key);
  return null;
}

function withSecurity(res: Response): Response {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) r.headers.set(k, v);
  return r;
}

function parseDuration(s: string): number | null {
  s = s.trim();
  const d = /^(-?\d+)d$/.exec(s);
  if (d) return parseInt(d[1], 10) * 86400_000;
  // Subset of Go's time.ParseDuration: sequences like 24h, 1h30m, 90s.
  if (!/^(\d+(\.\d+)?(ns|us|µs|ms|s|m|h))+$/.test(s)) return null;
  const unit: Record<string, number> = { ns: 1e-6, us: 1e-3, µs: 1e-3, ms: 1, s: 1000, m: 60_000, h: 3_600_000 };
  let total = 0;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)(ns|us|µs|ms|s|m|h)/g)) total += parseFloat(m[1]) * unit[m[2]];
  return total;
}

export async function handleAdmin(req: Request, env: Env, rest: string): Promise<Response> {
  const denied = await adminAuth(req, env);
  if (denied) return denied;
  return withSecurity(await adminRoute(req, env, rest));
}

async function adminRoute(req: Request, env: Env, rest: string): Promise<Response> {
  const frontendURL = (env.FRONTEND_URL || 'http://localhost:8000').replace(/\/+$/, '');
  const withURL = <T extends { slug: string; token: string; url?: string }>(l: T) => ({ ...l, url: `${frontendURL}/blog/${l.slug}?token=${l.token}` });
  const m = req.method;
  let mm: RegExpExecArray | null;

  if (m === 'GET' && rest === '/articles') {
    const lang = new URL(req.url).searchParams.get('lang') || '';
    const summaries = [];
    for (const a of getAllArticles(lang)) {
      const [links, stats] = await Promise.all([linksForSlug(env.DB, a.slug), articleStats(env.DB, a.slug)]);
      summaries.push({ slug: a.slug, title: a.title, lang: a.lang, visibility: a.visibility, totalViews: stats.totalViews, linkCount: links.length, publishedAt: a.publishedAt });
    }
    return json({ articles: summaries });
  }
  if ((mm = /^\/articles\/([^/]+)\/share-links\/?$/.exec(rest))) {
    const slug = decodeURIComponent(mm[1]);
    if (m === 'GET') return json({ links: (await linksForSlug(env.DB, slug)).map(withURL) });
    if (m === 'POST') {
      let body: { label?: string; maxUses?: number | null; expiresIn?: string };
      try {
        body = await req.json();
      } catch {
        return json({ error: 'Invalid request body' }, 400);
      }
      let expiresAt: Date | null = null;
      if (body.expiresIn) {
        const ms = parseDuration(body.expiresIn);
        if (ms === null) return json({ error: 'Invalid expiresIn format. Use: 24h, 7d, 30d' }, 400);
        expiresAt = new Date(Date.now() + ms);
      }
      try {
        const link = await createLink(env.DB, slug, body.label ?? '', body.maxUses ?? null, expiresAt);
        return json(withURL(link), 201);
      } catch {
        return json({ error: 'Failed to create share link' }, 500);
      }
    }
  }
  if (m === 'GET' && (mm = /^\/articles\/([^/]+)\/stats\/?$/.exec(rest))) {
    return json(await articleStats(env.DB, decodeURIComponent(mm[1])));
  }
  if (m === 'GET' && rest === '/share-links') return json({ links: (await allLinks(env.DB)).map(withURL) });
  if (m === 'DELETE' && (mm = /^\/share-links\/([^/]+)$/.exec(rest))) {
    const id = Number(mm[1]);
    if (!Number.isInteger(id)) return json({ error: 'Invalid link ID' }, 400);
    if (!(await revokeLink(env.DB, id))) return json({ error: 'Share link not found' }, 404);
    return json({ status: 'revoked' });
  }
  if (m === 'POST' && rest === '/refresh-cache') return refreshCache();
  return notFound(new URL(req.url).pathname);
}

export function notFound(path: string): Response {
  return json({ error: 'not_found', path, message: 'Route not found. Available: /api/health, /api/articles, /api/articles/{slug}' }, 404);
}
