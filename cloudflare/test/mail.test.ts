import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import worker from '../src/index';
import { plusAddress, verifyWebhook } from '../src/mail';
import { testEnv } from './helpers';

const SECRET = 'whsec_' + btoa('0123456789abcdef0123456789abcdef');

async function sign(id: string, ts: string, body: string, secret = SECRET): Promise<string> {
  const raw = atob(secret.replace(/^whsec_/, ''));
  const keyBytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  return 'v1,' + btoa(String.fromCharCode(...mac));
}

async function signedHeaders(body: string, id = 'msg_1', ts = String(Math.floor(Date.now() / 1000))): Promise<Headers> {
  return new Headers({ 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': await sign(id, ts, body), 'Content-Type': 'application/json' });
}

const env: Env = {
  ...testEnv,
  RESEND_API_KEY: 're_test',
  RESEND_WEBHOOK_SECRET: SECRET,
  MAIL_FORWARD_TO: 'me@gmail.com',
  MAIL_FORWARD_FROM: 'forward@tomandrieu.com',
};

async function post(body: string, headers: Headers, e: Env = env): Promise<Response> {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request('https://api.tomandrieu.com/api/inbound/email', { method: 'POST', body, headers }), e, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

const RAW = [
  'From: Alice Martin <alice@example.org>',
  'To: contact@tomandrieu.com',
  'Subject: Bonjour',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="b"',
  '',
  '--b',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Salut Tom',
  '--b',
  'Content-Type: text/plain; name="note.txt"',
  'Content-Disposition: attachment; filename="note.txt"',
  'Content-Transfer-Encoding: base64',
  '',
  btoa('pj'),
  '--b--',
  '',
].join('\r\n');

function mockResend() {
  const sent: { url: string; init?: RequestInit }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    sent.push({ url, init });
    if (url.startsWith('https://api.resend.com/emails/receiving/')) {
      return Response.json({ id: 'em_1', to: ['contact@tomandrieu.com'], raw: { download_url: 'https://raw.test/em_1' } });
    }
    if (url === 'https://raw.test/em_1') return new Response(RAW);
    if (url === 'https://api.resend.com/emails') return Response.json({ id: 'out_1' });
    return new Response('unexpected', { status: 500 });
  });
  return sent;
}

afterEach(() => vi.restoreAllMocks());

describe('verifyWebhook', () => {
  it('accepts a valid signature and rejects tampering or stale timestamps', async () => {
    const body = '{"a":1}';
    expect(await verifyWebhook(SECRET, await signedHeaders(body), body)).toBe(true);
    expect(await verifyWebhook(SECRET, await signedHeaders(body), '{"a":2}')).toBe(false);
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    expect(await verifyWebhook(SECRET, await signedHeaders(body, 'msg_1', old), body)).toBe(false);
    expect(await verifyWebhook(SECRET, new Headers(), body)).toBe(false);
  });
});

describe('plusAddress', () => {
  it('tags the forward address with the original local part', () => {
    expect(plusAddress('me@gmail.com', 'Contact@tomandrieu.com')).toBe('me+contact@gmail.com');
    expect(plusAddress('me@gmail.com', '')).toBe('me@gmail.com');
  });
});

describe('POST /api/inbound/email', () => {
  it('returns 503 when not configured', async () => {
    const res = await post('{}', new Headers(), testEnv);
    expect(res.status).toBe(503);
  });

  it('rejects an unsigned call', async () => {
    const res = await post('{}', new Headers({ 'svix-id': 'x' }));
    expect(res.status).toBe(401);
  });

  it('ignores other event types', async () => {
    const body = JSON.stringify({ type: 'email.sent', data: {} });
    const res = await post(body, await signedHeaders(body, 'msg_other'));
    expect(await res.json()).toEqual({ status: 'ignored' });
  });

  it('forwards a received email once, with attachments and reply-to', async () => {
    const sent = mockResend();
    const body = JSON.stringify({ type: 'email.received', data: { email_id: 'em_1', to: ['contact@tomandrieu.com'] } });
    const res = await post(body, await signedHeaders(body, 'msg_fwd'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'forwarded' });

    const out = sent.find((s) => s.url === 'https://api.resend.com/emails')!;
    const payload = JSON.parse(String(out.init!.body));
    expect(payload.from).toBe('Alice Martin via tomandrieu.com <forward@tomandrieu.com>');
    expect(payload.to).toEqual(['me+contact@gmail.com']);
    expect(payload.reply_to).toEqual(['alice@example.org']);
    expect(payload.subject).toBe('Bonjour');
    expect(payload.text).toContain('Salut Tom');
    expect(payload.attachments).toEqual([{ filename: 'note.txt', content: btoa('pj'), content_type: 'text/plain' }]);
    expect(payload.headers['X-Original-To']).toBe('contact@tomandrieu.com');

    const again = await post(body, await signedHeaders(body, 'msg_fwd'));
    expect(await again.json()).toEqual({ status: 'duplicate' });
    expect(sent.filter((s) => s.url === 'https://api.resend.com/emails')).toHaveLength(1);
  });

  it('returns 502 (so Resend retries) when the forward fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/emails/receiving/')) return Response.json({ raw: { download_url: 'https://raw.test/x' } });
      if (url === 'https://raw.test/x') return new Response(RAW);
      return new Response('boom', { status: 500 });
    });
    const body = JSON.stringify({ type: 'email.received', data: { email_id: 'em_2', to: ['a@tomandrieu.com'] } });
    const res = await post(body, await signedHeaders(body, 'msg_fail'));
    expect(res.status).toBe(502);
  });
});
