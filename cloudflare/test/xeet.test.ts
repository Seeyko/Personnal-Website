// Port of backend/handlers/xeet_test.go.
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getXeet, xeetToken } from '../src/xeet';
import { testEnv } from './helpers';

describe('xeetToken', () => {
  const cases: Record<string, string> = {
    '2123466113795432648': '55b2cxzhhfw',
    '2115704309929386068': '54moiq7f21t',
    '2112091140979921403': '54bbvp1snf',
    '2108209643172581725': '53z4w5tj3fk',
    '1737101797389463987': '47l9l1xq412',
    '1726898015649345646': '46p7kbcfq',
    '1629307668568633344': '3y6mctgwzxo',
    '20': '6dq1a2xwd93',
  };
  for (const [id, want] of Object.entries(cases)) it(id, () => expect(xeetToken(id)).toBe(want));
});

class MemCache {
  store = new Map<string, Response>();
  async match(r: Request) {
    return this.store.get(r.url)?.clone();
  }
  async put(r: Request, res: Response) {
    this.store.set(r.url, res);
  }
}

async function run(id: string, cache: MemCache) {
  const ctx = createExecutionContext();
  const res = await getXeet(testEnv, ctx, id, cache as unknown as Cache);
  await waitOnExecutionContext(ctx);
  return res;
}

afterEach(() => vi.restoreAllMocks());

describe('getXeet', () => {
  it('wraps the tweet in { data } and caches it', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{"id_str":"20","text":"hi"}', { status: 200 }));
    const cache = new MemCache();
    const res = await run('20', cache);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { id_str: '20', text: 'hi' } });
    expect(spy.mock.calls[0][0]).toBe(`https://x-upstream.test/tweet-result?id=20&lang=en&token=${xeetToken('20')}`);
    await run('20', cache);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('404 with data:null for a deleted tweet', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{"__typename":"TweetTombstone"}', { status: 200 }));
    const res = await run('21', new MemCache());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ data: null });
  });

  it('502 when X refuses, without caching', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('', { status: 403 }));
    const cache = new MemCache();
    expect((await run('22', cache)).status).toBe(502);
    expect((await run('22', cache)).status).toBe(502);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('400 for a bad id', async () => {
    expect((await run('abc', new MemCache())).status).toBe(400);
  });
});
