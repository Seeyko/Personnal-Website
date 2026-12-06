import data from './generated/articles.json';

export type Visibility = 'public' | 'password' | 'shared';

export interface StoredArticle {
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverImage: string;
  publishedAt: string; // RFC 3339, UTC
  readingTime: number;
  lang: string;
  visibility: Visibility;
  passwordHash?: string;
}

/** JSON shape of an article in API answers (field order and omitempty as the Go model). */
export interface ApiArticle {
  slug: string;
  title: string;
  excerpt: string;
  content?: string;
  coverImage: string;
  publishedAt: string;
  readingTime: number;
  lang: string;
  private?: boolean;
  visibility?: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

let articles: StoredArticle[] = data as StoredArticle[];

/** Test hook: replace the bundled articles. */
export function setArticles(list: StoredArticle[]): void {
  articles = list;
}

export function allArticles(): StoredArticle[] {
  return articles;
}

export function toApi(a: StoredArticle, withContent: boolean): ApiArticle {
  const out = { slug: a.slug, title: a.title, excerpt: a.excerpt } as ApiArticle;
  if (withContent && a.content) out.content = a.content;
  out.coverImage = a.coverImage;
  out.publishedAt = a.publishedAt;
  out.readingTime = a.readingTime;
  out.lang = a.lang;
  if (a.visibility === 'password') out.private = true;
  if (a.visibility) out.visibility = a.visibility;
  return out;
}

const langMatches = (a: StoredArticle, lang: string) => a.lang === lang || (lang === '' && a.lang === 'fr');

function paginate<T>(list: T[], page: number, limit: number): { items: T[]; pagination: Pagination } {
  const total = list.length;
  const totalPages = Math.ceil(total / limit);
  const start = (page - 1) * limit;
  const end = Math.min(start + limit, total);
  if (start >= total) {
    return { items: [], pagination: { page, limit, total, totalPages, hasNext: false, hasPrev: page > 1 } };
  }
  return { items: list.slice(start, end), pagination: { page, limit, total, totalPages, hasNext: end < total, hasPrev: page > 1 } };
}

/** Public articles of a language, paginated (visibility filtered before pagination). */
export function getPublicArticles(page: number, limit: number, lang: string) {
  return paginate(articles.filter((a) => langMatches(a, lang) && a.visibility === 'public'), page, limit);
}

/** Every article of a language (admin listing). */
export function getAllArticles(lang: string): StoredArticle[] {
  return articles.filter((a) => langMatches(a, lang));
}

/** Article by slug in the language, falling back to any language. */
export function getArticle(slug: string, lang: string): StoredArticle | undefined {
  slug = slug.replace(/\/$/, '');
  return articles.find((a) => a.slug === slug && a.lang === lang) ?? articles.find((a) => a.slug === slug);
}
