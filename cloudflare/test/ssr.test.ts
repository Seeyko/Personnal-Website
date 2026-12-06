// Port of backend/handlers/ssr_test.go.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { detectLang } from '../src/ssr';
import { call, seedArticles } from './helpers';

beforeEach(seedArticles);

const headerOf = (html: string) =>
  (html.match(/<header class="header"[\s\S]*?<\/header>/)?.[0] ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+/g, ' ')
    .split('> <')
    .join('><')
    .trim();

describe('blog template', () => {
  for (const [path, want] of [
    ['/blog/', 200],
    ['/blog/bonjour/', 200],
    ['/blog/does-not-exist/', 404],
  ] as const) {
    it(`${path} keeps the site header and self-hosted assets`, async () => {
      const res = await call(path);
      expect(res.status).toBe(want);
      const html = await res.text();
      const hrefs = [...html.matchAll(/<a href="([^"]+)" class="nav-link/g)].map((m) => m[1]).join(' ');
      expect(hrefs).toBe('/#now /#work /#timeline /#about /#contact /things /posts');
      expect(html).not.toContain('nav-link active');
      for (const s of ['href="/assets/fonts/fonts.css"', 'src="/assets/vendor/gsap.min.js"', 'src="/assets/vendor/ScrollTrigger.min.js"', 'src="/js/theme-manager.js?v=', 'window.__SSR_DATA__']) {
        expect(html).toContain(s);
      }
      for (const s of ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com']) expect(html).not.toContain(s);
    });
  }

  it('article page has JSON-LD and Open Graph, 404 is noindex', async () => {
    const article = await (await call('/blog/bonjour/')).text();
    expect(article).toContain('"@type": "BlogPosting"');
    expect(article).toContain('<meta property="og:type" content="article" />');
    expect(article).toContain('<meta property="og:image" content="https://api.tomandrieu.com/api/articles/bonjour/image/cover.png" />');
    expect(article).toContain('<p>Du texte.</p>');
    const nf = await (await call('/blog/does-not-exist/')).text();
    expect(nf).toContain('<meta name="robots" content="noindex, nofollow" />');
  });

  it('header matches frontend/blog.html', async () => {
    let frontend: string;
    try {
      frontend = readFileSync('../frontend/blog.html', 'utf8');
    } catch {
      return; // file system not reachable from the test isolate
    }
    const listing = await (await call('/blog/')).text();
    expect(headerOf(listing)).toBe(headerOf(frontend));
  });

  it('password article renders the unlock shell without content', async () => {
    const res = await call('/blog/secret/');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<title>Private Article - Tom Andrieu</title>');
    expect(html).toContain('"requiresPassword":true');
    expect(html).not.toContain('Du texte');
  });

  it('shared article without token is a 404', async () => {
    expect((await call('/blog/partage/')).status).toBe(404);
  });

  it('listing is in French with dates in French', async () => {
    const html = await (await call('/blog/')).text();
    expect(html).toContain('16 janvier 2026');
    expect(html).toContain('min de lecture');
    expect(html).not.toContain('Secret');
  });
});

describe('detectLang', () => {
  const cases: [string, string, string, string, string][] = [
    ['no header (crawler)', '', '', '', 'fr'],
    ['English browser', '', '', 'en-US', 'en'],
    ['French browser', '', '', 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7', 'fr'],
    ['English first, French listed too', '', '', 'en-US,en;q=0.9,fr;q=0.8', 'en'],
    ['q-values win over order', '', '', 'fr;q=0.5, en;q=0.8', 'en'],
    ['other language first, then English', '', '', 'de-DE,de;q=0.9,en;q=0.8', 'en'],
    ['neither language', '', '', 'de-DE,de;q=0.9', 'fr'],
    ['English refused', '', '', 'en;q=0', 'fr'],
    ['cookie beats Accept-Language', '', 'fr', 'en-US', 'fr'],
    ['cookie en on a French browser', '', 'en', 'fr-FR,fr', 'en'],
    ['?lang beats the cookie', 'lang=en', 'fr', 'fr-FR', 'en'],
    ['unknown cookie ignored', '', 'de', 'en-US', 'en'],
    ['unknown ?lang ignored', 'lang=de', '', 'en-GB', 'en'],
  ];
  for (const [name, query, cookie, accept, want] of cases) {
    it(name, () => {
      const headers: Record<string, string> = {};
      if (cookie) headers.Cookie = `lang=${cookie}`;
      if (accept) headers['Accept-Language'] = accept;
      expect(detectLang(new Request(`https://tomandrieu.com/blog/?${query}`, { headers }))).toBe(want);
    });
  }
});

describe('language SEO', () => {
  const cases = [
    ['/blog/', '', 'fr', 'https://tomandrieu.com/blog/', 'hreflang="en" href="https://tomandrieu.com/blog/?lang=en"'],
    ['/blog/bonjour/', '', 'fr', 'https://tomandrieu.com/blog/bonjour/', 'hreflang="en" href="https://tomandrieu.com/blog/bonjour/?lang=en"'],
    ['/blog/?lang=en', '', 'en', 'https://tomandrieu.com/blog/?lang=en', 'hreflang="fr" href="https://tomandrieu.com/blog/"'],
    ['/blog/', 'en-US,en;q=0.9,fr;q=0.8', 'en', 'https://tomandrieu.com/blog/?lang=en', 'hreflang="fr" href="https://tomandrieu.com/blog/"'],
  ];
  for (const [path, accept, lang, canonical, alt] of cases) {
    it(`${path} (${accept || 'no header'})`, async () => {
      const html = await (await call(path, { headers: accept ? { 'Accept-Language': accept } : {} })).text();
      expect(html).toContain(`<html lang="${lang}">`);
      expect(html).toContain(`<link rel="canonical" href="${canonical}" />`);
      expect(html).toContain(alt);
    });
  }
});

describe('sitemap and robots', () => {
  it('sitemap lists public articles with hreflang', async () => {
    const xml = await (await call('/sitemap.xml')).text();
    expect(xml).toContain('<loc>https://tomandrieu.com/blog/bonjour/</loc>');
    expect(xml).toContain('hreflang="en" href="https://tomandrieu.com/blog/bonjour/?lang=en"');
    expect(xml).not.toContain('secret');
    for (const p of ['/', '/posts', '/things', '/blog/']) expect(xml).toContain(`<loc>https://tomandrieu.com${p}</loc>`);
  });
  it('robots points to the sitemap', async () => {
    expect(await (await call('/robots.txt')).text()).toBe('User-agent: *\nAllow: /\n\nSitemap: https://tomandrieu.com/sitemap.xml\n');
  });
});
