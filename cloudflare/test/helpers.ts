import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import bcrypt from 'bcryptjs';
import { setArticles, type StoredArticle } from '../src/articles';
import type { Env } from '../src/env';
import worker from '../src/index';

export const testEnv = env as unknown as Env;

export async function call(path: string, init: RequestInit = {}, host = 'tomandrieu.com'): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`https://${host}${path}`, init), testEnv, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

export const PASSWORD = 'open-sesame';
const base = { coverImage: '', readingTime: 1, content: '<p>Du texte.</p>\n' };

/** One public FR article (+EN), one password one, one shared one. */
export function seedArticles(): void {
  const hash = bcrypt.hashSync(PASSWORD, 4);
  const list: StoredArticle[] = [
    { ...base, slug: 'bonjour', title: 'Bonjour', excerpt: 'Un premier article.', publishedAt: '2026-01-16T00:00:00Z', lang: 'fr', visibility: 'public', coverImage: '/api/articles/bonjour/image/cover.png' },
    { ...base, slug: 'bonjour', title: 'Hello', excerpt: 'A first article.', publishedAt: '2026-01-16T00:00:00Z', lang: 'en', visibility: 'public' },
    { ...base, slug: 'secret', title: 'Secret', excerpt: 'Caché.', publishedAt: '2026-01-10T00:00:00Z', lang: 'fr', visibility: 'password', passwordHash: hash },
    { ...base, slug: 'partage', title: 'Partagé', excerpt: 'Par lien.', publishedAt: '2026-01-05T00:00:00Z', lang: 'fr', visibility: 'shared' },
  ];
  setArticles(list);
}
