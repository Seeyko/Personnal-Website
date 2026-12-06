import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { generateToken } from '../src/jwt';
import { call, PASSWORD, seedArticles } from './helpers';

const DB = (env as unknown as { DB: D1Database }).DB;
const ADMIN = { Authorization: 'Bearer test-admin-key' };

beforeEach(async () => {
  seedArticles();
  await DB.exec('DELETE FROM share_links; DELETE FROM access_log; DELETE FROM rate_limits;');
});

describe('public API', () => {
  it('health', async () => {
    expect(await (await call('/api/health', {}, 'api.tomandrieu.com')).json()).toEqual({ status: 'ok', version: '1.0.0' });
    expect(await (await call('/', {}, 'api.tomandrieu.com')).json()).toMatchObject({ status: 'ok' });
  });

  it('lists public articles of a language', async () => {
    const body = (await (await call('/api/articles?lang=fr')).json()) as { articles: { slug: string; content?: string }[]; pagination: { total: number } };
    expect(body.articles.map((a) => a.slug)).toEqual(['bonjour']);
    expect(body.articles[0].content).toBeUndefined();
    expect(body.pagination).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1, hasNext: false, hasPrev: false });
  });

  it('returns a public article and logs the view', async () => {
    const body = (await (await call('/api/articles/bonjour?lang=en')).json()) as { article: { title: string; content: string } };
    expect(body.article.title).toBe('Hello');
    expect(body.article.content).toContain('Du texte');
    const n = await DB.prepare('SELECT COUNT(*) AS n FROM access_log').first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it('404 for an unknown article', async () => {
    expect((await call('/api/articles/nope')).status).toBe(404);
  });

  it('password article: metadata only, then unlock, then content', async () => {
    const meta = (await (await call('/api/articles/secret')).json()) as { requiresPassword: boolean; article: { content?: string; private: boolean } };
    expect(meta.requiresPassword).toBe(true);
    expect(meta.article.private).toBe(true);
    expect(meta.article.content).toBeUndefined();

    const bad = await call('/api/articles/secret/unlock', { method: 'POST', body: JSON.stringify({ password: 'nope' }) });
    expect(bad.status).toBe(401);

    const ok = await call('/api/articles/secret/unlock', { method: 'POST', body: JSON.stringify({ password: PASSWORD }) });
    expect(ok.status).toBe(200);
    const { token, expiresAt } = (await ok.json()) as { token: string; expiresAt: string };
    expect(expiresAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);

    const full = (await (await call('/api/articles/secret', { headers: { Authorization: `Bearer ${token}` } })).json()) as { article: { content: string } };
    expect(full.article.content).toContain('Du texte');

    const wrong = await call('/api/articles/secret', { headers: { Authorization: 'Bearer abc.def.ghi' } });
    expect(wrong.status).toBe(401);
  });

  it('accepts tokens signed like the Go backend', async () => {
    const { token } = await generateToken('test-secret', 'secret', 1);
    expect((await call('/api/articles/secret', { headers: { Authorization: `Bearer ${token}` } })).status).toBe(200);
  });

  it('rate limits unlock attempts', async () => {
    const statuses = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await call('/api/articles/secret/unlock', { method: 'POST', body: '{"password":"x"}', headers: { 'CF-Connecting-IP': '1.2.3.4' } })).status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });

  it('CORS for the frontend origin only', async () => {
    const res = await call('/api/articles', { headers: { Origin: 'https://tomandrieu.com' } }, 'api.tomandrieu.com');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://tomandrieu.com');
    const other = await call('/api/articles', { headers: { Origin: 'https://evil.example' } }, 'api.tomandrieu.com');
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const pre = await call('/api/articles/secret/unlock', { method: 'OPTIONS', headers: { Origin: 'https://tomandrieu.com', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' } });
    expect(pre.headers.get('Access-Control-Allow-Methods')).toBe('POST');
  });

  it('serves article images from the assets', async () => {
    expect((await call('/api/articles/..%2f/image/x.png')).status).toBe(404);
  });
});

describe('admin API and share links', () => {
  it('refuses without the key', async () => {
    const res = await call('/api/admin-mxq98/articles');
    expect(res.status).toBe(401);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('creates a share link that opens a shared article, then revokes it', async () => {
    const created = await call('/api/admin-mxq98/articles/partage/share-links', { method: 'POST', headers: ADMIN, body: JSON.stringify({ label: 'Ami', maxUses: 5, expiresIn: '7d' }) });
    expect(created.status).toBe(201);
    const link = (await created.json()) as { id: number; token: string; url: string; maxUses: number };
    expect(link.token).toHaveLength(22);
    expect(link.url).toBe(`https://tomandrieu.com/blog/partage?token=${link.token}`);

    expect((await call('/api/articles/partage')).status).toBe(403);
    expect((await call(`/api/articles/partage?token=${link.token}`)).status).toBe(200);
    expect((await call(`/blog/partage/?token=${link.token}`)).status).toBe(200);

    const stats = (await (await call('/api/admin-mxq98/articles/partage/stats', { headers: ADMIN })).json()) as { totalViews: number; viewsByLink: { label: string }[] };
    expect(stats.totalViews).toBe(1);
    expect(stats.viewsByLink[0].label).toBe('Ami');

    const list = (await (await call('/api/admin-mxq98/articles', { headers: ADMIN })).json()) as { articles: { slug: string; linkCount: number }[] };
    expect(list.articles.find((a) => a.slug === 'partage')!.linkCount).toBe(1);

    expect((await call(`/api/admin-mxq98/share-links/${link.id}`, { method: 'DELETE', headers: ADMIN })).status).toBe(200);
    expect((await call(`/api/articles/partage?token=${link.token}`)).status).toBe(403);
    expect((await call('/api/admin-mxq98/share-links/999', { method: 'DELETE', headers: ADMIN })).status).toBe(404);
  });

  it('rejects a bad expiresIn', async () => {
    const res = await call('/api/admin-mxq98/articles/partage/share-links', { method: 'POST', headers: ADMIN, body: '{"expiresIn":"soon"}' });
    expect(res.status).toBe(400);
  });
});

describe('routing', () => {
  it('redirects www to the apex', async () => {
    const res = await call('/blog/?lang=en', {}, 'www.tomandrieu.com');
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe('https://tomandrieu.com/blog/?lang=en');
  });
  it('old /contenu goes to /posts', async () => {
    expect((await call('/contenu/')).headers.get('Location')).toBe('https://tomandrieu.com/posts');
  });
  it('unknown API route is a JSON 404', async () => {
    const res = await call('/api/nothing');
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: 'not_found', path: '/api/nothing' });
  });
});

describe('security', () => {
  it('locks unlock attempts after 10 failures spread over several minutes', async () => {
    const { recordFailure, checkRequest, UNLOCK_LIMIT } = await import('../src/ratelimit');
    const key = 'unlock:9.9.9.9:secret';
    const realNow = Date.now;
    let t = realNow();
    Date.now = () => t;
    try {
      let locked = false;
      for (let i = 0; i < 10; i++) {
        locked = (await recordFailure(DB, key, UNLOCK_LIMIT)).locked;
        t += 20_000; // 3 per minute: never throttled, still locked at the 10th
      }
      expect(locked).toBe(true);
      expect(await checkRequest(DB, key, UNLOCK_LIMIT)).toMatchObject({ allowed: false, reason: 'locked_out' });
    } finally {
      Date.now = realNow;
    }
  });

  it('internal image copies are not reachable directly, even encoded', async () => {
    for (const p of ['/__articles/bonjour/cover.png', '/%5F%5Farticles/bonjour/cover.png', '//__articles/bonjour/cover.png']) {
      const res = await call(p);
      expect(res.headers.get('Content-Type') || '').not.toContain('image');
    }
  });
});
