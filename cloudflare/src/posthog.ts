import type { Env } from './env';

/** Fire-and-forget server-side capture (same events as the Go backend). */
export function capture(env: Env, ctx: ExecutionContext, distinctId: string, event: string, properties: Record<string, unknown>): void {
  if (!env.POSTHOG_API_KEY) return;
  const host = (env.POSTHOG_HOST || 'https://eu.i.posthog.com').replace(/\/$/, '');
  ctx.waitUntil(
    fetch(`${host}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: env.POSTHOG_API_KEY, event, distinct_id: distinctId, properties }),
    }).then(
      () => undefined,
      () => undefined,
    ),
  );
}
