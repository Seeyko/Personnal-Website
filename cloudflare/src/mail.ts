// Inbound mail for @tomandrieu.com: Resend receives it (MX) and calls this webhook on `email.received`;
// we fetch the raw message and send it on to the personal mailbox through Resend.
import PostalMime from 'postal-mime';
import { json, type Env } from './env';

const RESEND_API = 'https://api.resend.com';
const TOLERANCE_S = 5 * 60;

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Svix signature check (Resend webhooks): HMAC-SHA256 of `${id}.${timestamp}.${body}`. */
export async function verifyWebhook(secret: string, headers: Headers, body: string, now = Date.now()): Promise<boolean> {
  const id = headers.get('svix-id');
  const ts = headers.get('svix-timestamp');
  const sigs = headers.get('svix-signature');
  if (!secret || !id || !ts || !sigs) return false;
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > TOLERANCE_S) return false;
  const key = await crypto.subtle.importKey('raw', b64ToBytes(secret.replace(/^whsec_/, '')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  const expected = bytesToB64(new Uint8Array(mac));
  return sigs.split(' ').some((s) => {
    const [v, sig] = s.split(',');
    return v === 'v1' && !!sig && safeEqual(sig, expected);
  });
}

/** `contact@tomandrieu.com` → `me+contact@gmail.com`, so Gmail filters can sort by original address. */
export function plusAddress(forwardTo: string, recipient: string): string {
  const [user, domain] = forwardTo.split('@');
  const tag = (recipient.split('@')[0] || '').toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return tag && domain ? `${user}+${tag}@${domain}` : forwardTo;
}

const ADDRESS = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const headerAddr = (v: string | undefined) => (v && ADDRESS.test(v) ? v : '');
const safeFilename = (v: string | null | undefined) => (v || 'piece-jointe').replace(/[\r\n"\\/]/g, '_').slice(0, 120);
const safeType = (v: string | undefined) => (v && /^[\w.+-]+\/[\w.+-]+$/.test(v) ? v : 'application/octet-stream');

function displayName(addr: { name?: string; address?: string } | undefined): string {
  // Shown in the From display name only: no address-like characters, so it can't pass for another sender.
  return (addr?.name || addr?.address || 'inconnu').replace(/["<>@:,;\\\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'inconnu';
}

async function resend(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(RESEND_API + path, {
    ...init,
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
}

interface ReceivedEvent {
  type: string;
  data?: { email_id?: string; to?: string[] };
}

export async function handleInboundMail(req: Request, env: Env): Promise<Response> {
  if (!env.RESEND_WEBHOOK_SECRET || !env.RESEND_API_KEY || !env.MAIL_FORWARD_TO || !env.MAIL_FORWARD_FROM) {
    return json({ error: 'mail forwarding not configured' }, 503);
  }
  const body = await req.text();
  if (!(await verifyWebhook(env.RESEND_WEBHOOK_SECRET, req.headers, body))) return json({ error: 'invalid signature' }, 401);

  let event: ReceivedEvent;
  try {
    event = JSON.parse(body);
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  if (event.type !== 'email.received' || !event.data?.email_id) return json({ status: 'ignored' });
  const emailId = event.data.email_id;
  const eventId = req.headers.get('svix-id')!;

  const seen = await env.DB.prepare('SELECT 1 FROM mail_forwards WHERE event_id = ?').bind(eventId).first();
  if (seen) return json({ status: 'duplicate' });

  const got = await resend(env, `/emails/receiving/${encodeURIComponent(emailId)}`);
  if (!got.ok) {
    console.error('resend get received email failed', got.status);
    return json({ error: 'fetch failed' }, 502);
  }
  const email = (await got.json()) as { to?: string[]; raw?: { download_url?: string } };
  if (!email.raw?.download_url) return json({ error: 'no raw content' }, 502);
  const raw = await fetch(email.raw.download_url);
  if (!raw.ok) return json({ error: 'raw download failed' }, 502);
  const parsed = await PostalMime.parse(await raw.arrayBuffer(), { attachmentEncoding: 'base64' });

  const recipient = (event.data.to?.[0] || email.to?.[0] || '').trim();
  const sender = parsed.from;
  const attachments = parsed.attachments.map((a) => ({
    filename: safeFilename(a.filename),
    content: String(a.content),
    content_type: safeType(a.mimeType),
    content_id: a.contentId ? a.contentId.replace(/^<|>$/g, '') : undefined,
  }));
  const replyTo = headerAddr(parsed.replyTo?.[0]?.address) || headerAddr(sender?.address);

  const sent = await resend(env, '/emails', {
    method: 'POST',
    headers: { 'Idempotency-Key': `fwd-${eventId}`.slice(0, 256) },
    body: JSON.stringify({
      from: `${displayName(sender)} via tomandrieu.com <${env.MAIL_FORWARD_FROM}>`,
      to: [plusAddress(env.MAIL_FORWARD_TO, recipient)],
      reply_to: replyTo ? [replyTo] : undefined,
      subject: parsed.subject || '(sans objet)',
      text: parsed.text || undefined,
      html: parsed.html || undefined,
      attachments: attachments.length ? attachments : undefined,
      headers: { 'X-Original-To': headerAddr(recipient), 'X-Original-From': headerAddr(sender?.address) },
    }),
  });
  if (!sent.ok) {
    console.error('resend forward failed', sent.status);
    return json({ error: 'forward failed' }, 502);
  }
  await env.DB.prepare('INSERT OR IGNORE INTO mail_forwards (event_id, email_id) VALUES (?, ?)').bind(eventId, emailId).run();
  return json({ status: 'forwarded' });
}
