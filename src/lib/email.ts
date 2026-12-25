import { createHash } from 'node:crypto';

/**
 * Outgoing email through Resend's HTTP API (https://resend.com/docs/api-reference).
 * No SDK: two endpoints are all the site needs.
 *
 * Without RESEND_API_KEY, development prints each message to the server log instead of
 * sending it, so the newsletter flow can be tried locally. Production refuses to pretend.
 */

export type EmailMessage = {
  /** NEWSLETTER_FROM unless set. Resend accepts any address on a verified domain. */
  from?: string;
  to: string;
  reply_to?: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
};

const API = 'https://api.resend.com';
/** Resend's batch endpoint accepts up to 100 messages per call. */
export const MAX_BATCH = 100;

/** Resend answered and refused the call: none of its messages were sent. */
export class EmailRefused extends Error {
  /** The plan's daily or monthly limit is used up. */
  readonly overLimit: boolean;
  /** The message itself (e.g. its address) is the problem, so trying again cannot help. */
  readonly badMessage: boolean;
  constructor(status: number, detail: string) {
    super(`Resend refused the email (${status}): ${detail.slice(0, 300)}`);
    this.overLimit = status === 429 && /(daily|monthly)_quota_exceeded/.test(detail);
    this.badMessage = status === 400 || status === 422;
  }
}

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.NEWSLETTER_FROM);
}

function devLog(messages: EmailMessage[]) {
  for (const m of messages) {
    console.info(`[email:dev] to=${m.to} subject=${JSON.stringify(m.subject)}\n${m.text}\n`);
  }
}

async function post(path: string, body: string, headers: Record<string, string>): Promise<void> {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body,
    // Without a limit, a stalled connection would hold the request (and, for a newsletter,
    // the claim on the post or email) until the host kills the function.
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new EmailRefused(res.status, await res.text().catch(() => ''));
}

/**
 * Sends up to MAX_BATCH messages in one call: all of them, or it throws. With `once`, repeating
 * the same call within a day delivers nothing new, so a call whose answer got lost can be retried.
 */
export async function sendEmails(messages: EmailMessage[], { once = false } = {}): Promise<void> {
  if (messages.length === 0) return;
  if (!emailConfigured()) {
    if (process.env.NODE_ENV === 'development') return devLog(messages);
    throw new Error('Email is not configured: set RESEND_API_KEY and NEWSLETTER_FROM.');
  }
  const from = process.env.NEWSLETTER_FROM as string;
  const payload = messages.map((m) => ({ from, ...m }));
  const body = JSON.stringify(payload.length === 1 ? payload[0] : payload);
  await post(
    payload.length === 1 ? '/emails' : '/emails/batch',
    body,
    once ? { 'Idempotency-Key': createHash('sha256').update(body).digest('hex') } : {},
  );
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
