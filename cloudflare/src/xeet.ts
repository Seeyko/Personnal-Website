// GET /api/xeet/{id}: proxy of X's syndication endpoint for react-xeet (port of handlers/xeet.go).
// The Cache API replaces the Go in-memory cache.
import type { Env } from './env';

const ID = /^[0-9]{1,40}$/;
const TTL = 6 * 3600;
const NOT_FOUND_TTL = 30 * 60;

/** Token the syndication endpoint expects, computed like X's embed script. */
export function xeetToken(id: string): string {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
}

function isTombstone(body: string): boolean {
  try {
    const p = JSON.parse(body);
    if (!p || typeof p !== 'object') return true;
    return p.__typename === 'TweetTombstone' || !p.id_str;
  } catch {
    return true;
  }
}

const jsonRes = (body: string, status: number, cacheControl?: string) =>
  new Response(body, { status, headers: { 'Content-Type': 'application/json', ...(cacheControl ? { 'Cache-Control': cacheControl } : {}) } });

export async function getXeet(env: Env, ctx: ExecutionContext, id: string, cache: Cache | null = (globalThis as { caches?: CacheStorage }).caches?.default ?? null): Promise<Response> {
  if (!ID.test(id)) return jsonRes('{"error":"invalid id"}', 400);

  // Cached entry: { body: string | null, expires: ms }
  const cacheKey = new Request(`https://xeet-cache.internal/${id}`);
  let entry: { body: string | null; expires: number } | null = null;
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) entry = await hit.json();
  }
  const now = Date.now();

  if (!entry || now > entry.expires) {
    const base = env.XEET_UPSTREAM || 'https://cdn.syndication.twimg.com';
    let status = 0;
    let body = '';
    try {
      const res = await fetch(`${base}/tweet-result?id=${id}&lang=en&token=${xeetToken(id)}`, {
        // X answers 400 to requests without a User-Agent (Workers send none by default).
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; tomandrieu.com)' },
        signal: AbortSignal.timeout(8000),
      });
      status = res.status;
      body = await res.text();
    } catch (e) {
      console.log(`xeet ${id}: X unavailable: ${e}`);
    }
    const valid = (() => {
      try {
        JSON.parse(body);
        return true;
      } catch {
        return false;
      }
    })();
    let fresh: { body: string | null; expires: number } | null = null;
    if (status === 0 || status >= 500 || status === 429) {
      if (!(entry && entry.body !== null)) return jsonRes('{"error":"upstream unavailable"}', 502);
    } else if (status === 200 && valid && !isTombstone(body)) {
      fresh = { body, expires: now + TTL * 1000 };
    } else if (status === 404 || (status === 200 && valid && isTombstone(body))) {
      fresh = { body: null, expires: now + NOT_FOUND_TTL * 1000 };
    } else {
      console.log(`xeet ${id}: unexpected answer from X: status ${status}, ${body.length} bytes`);
      if (!(entry && entry.body !== null)) return jsonRes('{"error":"upstream refused"}', 502);
    }
    if (fresh) {
      entry = fresh;
      if (cache) {
        // Keep stale copies a day past expiry so they can stand in when X is down.
        const put = cache.put(cacheKey, new Response(JSON.stringify(fresh), { headers: { 'Cache-Control': `max-age=${TTL + 86400}` } }));
        ctx.waitUntil(put);
      }
    }
  }

  if (entry!.body === null) return jsonRes('{"data":null}', 404, 'public, max-age=3600');
  return jsonRes(`{"data":${entry!.body}}`, 200, 'public, max-age=3600');
}
