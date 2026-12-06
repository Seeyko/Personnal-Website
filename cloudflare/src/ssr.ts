// Server-side rendered blog pages, sitemap and robots.txt (port of handlers/ssr.go).
import { getArticle, getPublicArticles, type Pagination, type StoredArticle } from './articles';
import { renderBlogTemplate } from './blog-template';
import { validateShareToken } from './db';
import type { Env } from './env';
import { esc, jsonForScript } from './html';

interface TplArticle {
  Slug: string;
  Title: string;
  Excerpt: string;
  Content: string;
  CoverImage: string;
  PublishedAt: string;
  ReadingTime: number;
  Lang: string;
}

export interface TemplateData {
  PageType: 'listing' | 'article' | 'not-found';
  Lang: string;
  AltLang: string;
  FrontendURL: string;
  APIURL: string;
  CanonicalURL: string;
  AltURL: string;
  Article: TplArticle;
  Articles: TplArticle[];
  Pagination?: Pagination;
  SSRDataJSON: string;
  ConfigJSON: string;
  JSONLD: string;
  NoIndex: boolean;
}

const LISTING_PAGE_SIZE = 10;
const SITEMAP_PAGE_SIZE = 100;
const EMPTY_ARTICLE: TplArticle = { Slug: '', Title: '', Excerpt: '', Content: '', CoverImage: '', PublishedAt: '0001-01-01T00:00:00Z', ReadingTime: 0, Lang: '' };

const trimSlash = (s: string) => s.replace(/\/+$/, '');
export const altLang = (lang: string) => (lang === 'en' ? 'fr' : 'en');

function tpl(a: StoredArticle, apiURL: string, withContent: boolean): TplArticle {
  return {
    Slug: a.slug,
    Title: a.title,
    Excerpt: a.excerpt,
    Content: withContent ? a.content : '',
    CoverImage: a.coverImage ? apiURL + a.coverImage : '',
    PublishedAt: a.publishedAt,
    ReadingTime: a.readingTime,
    Lang: a.lang,
  };
}

/** Highest-ranked "en"/"fr" in an Accept-Language header, or "". */
export function preferredLang(header: string): string {
  let best = '';
  let bestQ = 0;
  for (const part of header.split(',')) {
    const fields = part.split(';');
    const primary = fields[0].trim().toLowerCase().split('-')[0];
    if (primary !== 'en' && primary !== 'fr') continue;
    let q = 1;
    for (const p of fields.slice(1)) {
      const t = p.trim();
      if (t.startsWith('q=')) {
        const f = parseFloat(t.slice(2).trim());
        if (!Number.isNaN(f)) q = f;
      }
    }
    if (q > bestQ) {
      best = primary;
      bestQ = q;
    }
  }
  return best;
}

function cookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return undefined;
}

/** ?lang=, then the `lang` cookie, then Accept-Language, then French. */
export function detectLang(req: Request): string {
  const url = new URL(req.url);
  const q = url.searchParams.get('lang');
  if (q === 'en' || q === 'fr') return q;
  const c = cookie(req, 'lang');
  if (c === 'en' || c === 'fr') return c;
  return preferredLang(req.headers.get('Accept-Language') || '') || 'fr';
}

export function buildHreflangURLs(frontendURL: string, path: string, lang: string): [string, string] {
  const base = frontendURL + path;
  const other = altLang(lang);
  return lang === 'fr' ? [base, `${base}?lang=${other}`] : [`${base}?lang=${lang}`, base];
}

function articleJSONLD(a: TplArticle, canonicalURL: string, frontendURL: string): string {
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: a.Title,
    description: a.Excerpt,
    datePublished: a.PublishedAt.slice(0, 10),
    author: { '@type': 'Person', name: 'Tom Andrieu', url: frontendURL },
    publisher: { '@type': 'Person', name: 'Tom Andrieu' },
    mainEntityOfPage: canonicalURL,
    inLanguage: a.Lang,
    timeRequired: `PT${a.ReadingTime}M`,
  };
  if (a.CoverImage) ld.image = a.CoverImage;
  // Go's json.MarshalIndent puts a space after the colon.
  const body = jsonForScript(ld, { prefix: '  ', indent: '  ' });
  return `<script type="application/ld+json">\n  ${body}\n  </script>`;
}

function html(body: string, status: number): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function urls(env: Env) {
  return { frontendURL: trimSlash(env.FRONTEND_URL), apiURL: trimSlash(env.API_URL) };
}

function configJSON(env: Env): string {
  const { frontendURL, apiURL } = urls(env);
  return jsonForScript({ API_URL: apiURL, FRONTEND_URL: frontendURL });
}

export async function serveBlogPage(req: Request, env: Env, slug: string): Promise<Response> {
  const lang = detectLang(req);
  return slug ? renderArticle(req, env, slug.replace(/\/$/, ''), lang) : renderListing(req, env, lang);
}

function renderListing(req: Request, env: Env, lang: string): Response {
  const { frontendURL, apiURL } = urls(env);
  const p = parseInt(new URL(req.url).searchParams.get('page') || '', 10);
  const page = p > 0 ? p : 1;
  const { items, pagination } = getPublicArticles(page, LISTING_PAGE_SIZE, lang);
  const ssrArticles = items.map((a) => {
    const o: Record<string, unknown> = { slug: a.slug, title: a.title, excerpt: a.excerpt };
    if (a.coverImage) o.coverImage = a.coverImage;
    o.publishedAt = a.publishedAt.slice(0, 10);
    o.readingTime = a.readingTime;
    o.lang = a.lang;
    return o;
  });
  const [canonicalURL, altURL] = buildHreflangURLs(frontendURL, '/blog/', lang);
  const data: TemplateData = {
    PageType: 'listing',
    Lang: lang,
    AltLang: altLang(lang),
    FrontendURL: frontendURL,
    APIURL: apiURL,
    CanonicalURL: canonicalURL,
    AltURL: altURL,
    Article: EMPTY_ARTICLE,
    Articles: items.map((a) => tpl(a, apiURL, false)),
    Pagination: pagination,
    SSRDataJSON: jsonForScript({ articles: ssrArticles, pagination }),
    ConfigJSON: configJSON(env),
    JSONLD: '',
    NoIndex: false,
  };
  return html(renderBlogTemplate(data), 200);
}

async function renderArticle(req: Request, env: Env, slug: string, lang: string): Promise<Response> {
  const { frontendURL, apiURL } = urls(env);
  const article = getArticle(slug, lang);
  if (!article) return renderNotFound(env, lang);

  let canAccess = article.visibility === 'public';
  if (article.visibility === 'shared') {
    const token = new URL(req.url).searchParams.get('token');
    if (token) {
      const link = await validateShareToken(env.DB, token);
      if (link && link.slug === slug) canAccess = true;
    }
  }
  // Non-public articles without access → 404 (no slug enumeration); password ones get the unlock shell.
  if (!canAccess && article.visibility !== 'password') return renderNotFound(env, lang);

  let ssr: Record<string, unknown>;
  if (canAccess) {
    ssr = { slug: article.slug, title: article.title, excerpt: article.excerpt };
    if (article.content) ssr.content = article.content;
    if (article.coverImage) ssr.coverImage = apiURL + article.coverImage;
    ssr.publishedAt = article.publishedAt.slice(0, 10);
    ssr.readingTime = article.readingTime;
    ssr.lang = article.lang;
  } else {
    ssr = { slug: article.slug, title: '', excerpt: '', publishedAt: '', readingTime: 0, lang: '', requiresPassword: true };
  }

  const t = tpl(article, apiURL, canAccess);
  const [canonicalURL, altURL] = buildHreflangURLs(frontendURL, `/blog/${slug}/`, lang);
  const data: TemplateData = {
    PageType: 'article',
    Lang: lang,
    AltLang: altLang(lang),
    FrontendURL: frontendURL,
    APIURL: apiURL,
    CanonicalURL: canonicalURL,
    AltURL: altURL,
    Article: t,
    Articles: [],
    SSRDataJSON: jsonForScript({ article: ssr }),
    ConfigJSON: configJSON(env),
    JSONLD: article.visibility === 'public' ? articleJSONLD(t, canonicalURL, frontendURL) : '',
    NoIndex: !canAccess,
  };
  return html(renderBlogTemplate(data), 200);
}

function renderNotFound(env: Env, lang: string): Response {
  const { frontendURL, apiURL } = urls(env);
  const data: TemplateData = {
    PageType: 'not-found',
    Lang: lang,
    AltLang: '',
    FrontendURL: frontendURL,
    APIURL: apiURL,
    CanonicalURL: '',
    AltURL: '',
    Article: EMPTY_ARTICLE,
    Articles: [],
    SSRDataJSON: 'null',
    ConfigJSON: configJSON(env),
    JSONLD: '',
    NoIndex: true,
  };
  return html(renderBlogTemplate(data), 404);
}

export function serveSitemap(env: Env): Response {
  const { frontendURL } = urls(env);
  type Link = { hreflang: string; href: string };
  type U = { loc: string; lastmod?: string; links: Link[] };
  const out: U[] = [`/`, `/posts`, `/things`, `/blog/`].map((p) => ({ loc: frontendURL + p, links: [] }));

  const all = (lang: string) => {
    const list: StoredArticle[] = [];
    for (let page = 1; ; page++) {
      const r = getPublicArticles(page, SITEMAP_PAGE_SIZE, lang);
      list.push(...r.items);
      if (!r.pagination.hasNext) break;
    }
    return list;
  };
  const en = all('en');
  const enSlugs = new Set(en.map((a) => a.slug));
  const frSlugs = new Set<string>();
  for (const a of all('fr')) {
    const base = `${frontendURL}/blog/${a.slug}/`;
    const links: Link[] = [
      { hreflang: 'fr', href: base },
      { hreflang: 'x-default', href: base },
    ];
    if (enSlugs.has(a.slug)) links.push({ hreflang: 'en', href: `${base}?lang=en` });
    out.push({ loc: base, lastmod: a.publishedAt.slice(0, 10), links });
    frSlugs.add(a.slug);
  }
  for (const a of en) {
    if (frSlugs.has(a.slug)) continue;
    const base = `${frontendURL}/blog/${a.slug}/?lang=en`;
    out.push({
      loc: base,
      lastmod: a.publishedAt.slice(0, 10),
      links: [
        { hreflang: 'en', href: base },
        { hreflang: 'x-default', href: base },
      ],
    });
  }

  const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&#34;').replace(/'/g, '&#39;');
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">';
  for (const u of out) {
    xml += `\n  <url>\n    <loc>${x(u.loc)}</loc>`;
    if (u.lastmod) xml += `\n    <lastmod>${u.lastmod}</lastmod>`;
    for (const l of u.links) xml += `\n    <xhtml:link rel="alternate" hreflang="${x(l.hreflang)}" href="${x(l.href)}"></xhtml:link>`;
    xml += '\n  </url>';
  }
  xml += '\n</urlset>';
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}

export function serveRobots(env: Env): Response {
  const { frontendURL } = urls(env);
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${frontendURL}/sitemap.xml\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export { esc };
