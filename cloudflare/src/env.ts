export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  FRONTEND_URL: string;
  API_URL: string;
  API_HOST: string;
  ADMIN_SECRET_PATH: string;
  ADMIN_ALLOWED_IPS?: string;
  POSTHOG_HOST?: string;
  JWT_EXPIRATION_HOURS?: string;
  XEET_UPSTREAM?: string;
  // secrets
  JWT_SECRET: string;
  ADMIN_API_KEY: string;
  POSTHOG_API_KEY?: string;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body) + '\n', {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

/** Client IP as set by Cloudflare (clients can't forge it, unlike X-Forwarded-For). */
export function clientIP(req: Request): string {
  return req.headers.get('CF-Connecting-IP') || 'unknown';
}
