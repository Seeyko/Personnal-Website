// tomandrieu.com on Cloudflare: static site, SSR blog and API in one Worker.
// Replaces the nginx frontend + Go backend that ran on Dokploy (see docs/superpowers/plans/2026-12-06-migration-cloudflare.md).
import { getArticleHandler, handleAdmin, listArticles, notFound, refreshCache, serveImage, unlockArticle } from './api';
import { json, type Env } from './env';
import { handleInboundMail } from './mail';
import { serveBlogPage, serveRobots, serveSitemap } from './ssr';
import { getXeet } from './xeet';

const ADMIN_PAGE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};
const LONG_CACHE = /\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|webp|avif)$/i;

function allowedOrigins(env: Env): string[] {
  return ['http://localhost:8000', 'http://localhost:3000', env.FRONTEND_URL].filter(Boolean);
}

function cors(req: Request, env: Env, res: Response): Response {
  const origin = req.headers.get('Origin');
  if (!origin || !allowedOrigins(env).includes(origin)) return res;
  const r = new Response(res.body, res);
  r.headers.set('Access-Control-Allow-Origin', origin);
  r.headers.append('Vary', 'Origin');
  r.headers.set('Access-Control-Expose-Headers', 'Link');
  return r;
}

function preflight(req: Request, env: Env): Response {
  const origin = req.headers.get('Origin') || '';
  const method = (req.headers.get('Access-Control-Request-Method') || '').toUpperCase();
  const headers = new Headers({ Vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers' });
  if (allowedOrigins(env).includes(origin) && ['GET', 'POST', 'DELETE', 'OPTIONS', 'HEAD'].includes(method)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', method);
    const wanted = (req.headers.get('Access-Control-Request-Headers') || '')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    const ok = wanted.filter((h) => ['accept', 'content-type', 'authorization'].includes(h.toLowerCase()));
    if (ok.length) headers.set('Access-Control-Allow-Headers', ok.join(', '));
    headers.set('Access-Control-Max-Age', '300');
  }
  return new Response(null, { status: 200, headers });
}

async function api(req: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  const m = req.method === 'HEAD' ? 'GET' : req.method;
  const sub = path.slice(4); // after "/api"
  let mm: RegExpExecArray | null;
  const admin = `/${env.ADMIN_SECRET_PATH}`;

  if (m === 'GET' && sub === '/health') return json({ status: 'ok', version: '1.0.0' });
  if (m === 'GET' && sub === '/articles') return listArticles(new URL(req.url));
  if (m === 'GET' && (mm = /^\/articles\/([^/]+)\/?$/.exec(sub))) return getArticleHandler(req, env, ctx, decodeURIComponent(mm[1]));
  if (m === 'GET' && (mm = /^\/articles\/([^/]+)\/image\/([^/]+)$/.exec(sub))) return serveImage(req, env, decodeURIComponent(mm[1]), decodeURIComponent(mm[2]));
  if (m === 'POST' && (mm = /^\/articles\/([^/]+)\/unlock$/.exec(sub))) return unlockArticle(req, env, ctx, decodeURIComponent(mm[1]));
  if (m === 'POST' && sub === '/refresh') return refreshCache();
  if (m === 'POST' && sub === '/inbound/email') return handleInboundMail(req, env);
  if (m === 'GET' && (mm = /^\/xeet\/([^/]+)$/.exec(sub))) return getXeet(env, ctx, decodeURIComponent(mm[1]));
  if (env.ADMIN_SECRET_PATH && (sub === admin || sub.startsWith(admin + '/'))) return handleAdmin(req, env, sub.slice(admin.length));
  return notFound(path);
}

/** Blog SSR + SEO routes, served on every host like the Go router. */
async function backendPage(req: Request, env: Env, path: string): Promise<Response | null> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return null;
  if (path === '/blog' || path === '/blog/') return serveBlogPage(req, env, '');
  const mm = /^\/blog\/([^/]+)\/?$/.exec(path);
  if (mm) return serveBlogPage(req, env, decodeURIComponent(mm[1]));
  if (path.startsWith('/blog/')) return notFound(path);
  if (path === '/sitemap.xml') return serveSitemap(env);
  if (path === '/robots.txt') return serveRobots(env);
  return null;
}

async function asset(req: Request, env: Env, path: string, extra?: Record<string, string>): Promise<Response> {
  const res = await env.ASSETS.fetch(new Request(new URL(path, req.url), req));
  if (!extra) return res;
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(extra)) r.headers.set(k, v);
  return r;
}

/** nginx `try_files $uri $uri/ /index.html` with the old site's special pages. */
async function staticSite(req: Request, env: Env, path: string): Promise<Response> {
  if (path === '/things') return asset(req, env, '/things.html');
  if (path === '/posts') return asset(req, env, '/content.html');
  if (/^\/contenu\/?$/.test(path)) return Response.redirect(new URL('/posts', req.url).toString(), 301);
  if (env.ADMIN_SECRET_PATH && path === `/${env.ADMIN_SECRET_PATH}`) return asset(req, env, '/admin.html', ADMIN_PAGE_HEADERS);
  // Internal copies of the article images are only served through /api/articles/<slug>/image/<file>.
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    /* keep the raw path */
  }
  if (/^\/+__articles(\/|$)/i.test(decoded)) return asset(req, env, '/index.html');

  let res = await env.ASSETS.fetch(req);
  if (res.status === 404 && path.endsWith('/')) res = await asset(req, env, path + 'index.html');
  if (res.status === 404) res = await asset(req, env, '/index.html');
  if (res.ok && LONG_CACHE.test(path)) {
    res = new Response(res.body, res);
    res.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  }
  return res;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const host = url.hostname;

    if (host.startsWith('www.')) {
      url.hostname = host.slice(4);
      return Response.redirect(url.toString(), 301);
    }

    if (path === '/api' || path.startsWith('/api/')) {
      if (req.method === 'OPTIONS' && req.headers.get('Access-Control-Request-Method')) return preflight(req, env);
      try {
        return cors(req, env, await api(req, env, ctx, path));
      } catch (e) {
        console.error('api error', e);
        return cors(req, env, json({ error: 'internal error' }, 500));
      }
    }

    const page = await backendPage(req, env, path);
    if (page) return page;

    if (host === env.API_HOST) {
      if (path === '/') return json({ status: 'ok', message: 'Backend is running. API routes are under /api' });
      return notFound(path);
    }
    return staticSite(req, env, path);
  },
} satisfies ExportedHandler<Env>;
