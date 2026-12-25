import { createHash } from 'node:crypto';
import { lt, sql } from 'drizzle-orm';
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/db/client';
import { rateLimits } from '@/lib/db/schema';
import { clientIp } from '@/lib/request-security';

/**
 * Rate limits for the public endpoints (newsletter signup, booking requests, token links).
 *
 * Counters live in Postgres rather than memory: on serverless hosting every instance has its
 * own memory, so an in-process counter would let an attacker simply be routed to a fresh one.
 * One atomic upsert per check; fixed windows, which is plenty for abuse control.
 */

export type Limit = {
  /** Names the protected action, e.g. "subscribe". */
  bucket: string;
  /** Allowed requests per window. */
  max: number;
  windowMs: number;
};

export type Verdict = { ok: true } | { ok: false; retryAfterSeconds: number };

/** A stable, non-reversible id for an address or email, so rows hold no personal data. */
export function subjectHash(subject: string): string {
  const secret = process.env.NEXTAUTH_SECRET ?? 'dev-only-rate-limit-salt';
  return createHash('sha256').update(`${secret}\u0000${subject}`).digest('hex').slice(0, 32);
}

/** Counts one hit against `bucket` for `subject` and says whether it is still within the limit. */
export async function consume(limit: Limit, subject: string): Promise<Verdict> {
  const db = getDb();
  const key = `${limit.bucket}:${subjectHash(subject)}`;
  const windowSeconds = limit.windowMs / 1000;

  const result = await db.execute<{ hits: number; retry_after: number }>(sql`
    insert into ${rateLimits} (key, hits, reset_at)
    values (${key}, 1, now() + make_interval(secs => ${windowSeconds}))
    on conflict (key) do update set
      hits = case when ${rateLimits.resetAt} <= now() then 1 else ${rateLimits.hits} + 1 end,
      reset_at = case when ${rateLimits.resetAt} <= now()
                      then now() + make_interval(secs => ${windowSeconds})
                      else ${rateLimits.resetAt} end
    returning hits, ceil(extract(epoch from (reset_at - now())))::int as retry_after
  `);
  const row = result.rows[0];

  // Housekeeping: about one request in fifty clears rows whose window ended a day ago.
  if (Math.random() < 0.02) {
    db.delete(rateLimits)
      .where(lt(rateLimits.resetAt, sql`now() - interval '1 day'`))
      .catch((err) => console.warn('[rate-limit] cleanup failed', err));
  }

  if (Number(row.hits) <= limit.max) return { ok: true };
  return { ok: false, retryAfterSeconds: Math.max(1, Number(row.retry_after)) };
}

/**
 * Applies `limit` to the caller's address. On refusal it answers 429 (with Retry-After) and
 * returns false; the handler should then return without doing anything else.
 */
export async function limitByIp(
  req: NextApiRequest,
  res: NextApiResponse,
  limit: Limit,
  message = 'Too many requests. Please try again in a little while.',
): Promise<boolean> {
  const verdict = await consume(limit, clientIp(req));
  if (verdict.ok) return true;
  res.setHeader('Retry-After', String(verdict.retryAfterSeconds));
  res.status(429).json({ error: message });
  return false;
}
