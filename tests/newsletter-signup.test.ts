import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db/client';
import { countQueuedConfirmations, sendQueuedConfirmations } from '@/lib/newsletter';
import { freshDatabase } from './db';

const up = await freshDatabase('newsletter_signup');

/** Stands in for Resend. `answer` decides per address: true accepts, a number refuses with that status. */
let answer: (to: string) => true | number;
let delivered: string[];

vi.stubEnv('RESEND_API_KEY', 're_test');
vi.stubEnv('NEWSLETTER_FROM', 'Test <test@example.com>');
vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
  const body = JSON.parse(init.body) as { to: string } | Array<{ to: string }>;
  const to = (Array.isArray(body) ? body : [body]).map((m) => m.to);
  const refusal = to.map(answer).find((a) => a !== true);
  if (refusal) return Response.json({ name: 'refused' }, { status: refusal as number });
  delivered.push(...to);
  return Response.json({});
});

describe.skipIf(!up)('newsletter signup', () => {
  beforeEach(async () => {
    answer = () => true;
    delivered = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await getDb().execute(sql`truncate subscribers restart identity cascade`);
  });

  it('sends waiting confirmations once each, however often sending stops', async () => {
    await getDb().execute(sql`
      insert into subscribers (email, token) select 'p' || i || '@example.com', 't' || i from generate_series(1, 5) i`);

    answer = () => (delivered.length < 2 ? true : 429);
    expect(await sendQueuedConfirmations('Site')).toEqual({ sent: 2, left: 3 });
    expect(await countQueuedConfirmations()).toBe(3);

    // One address the service will never accept does not hold up the people after it.
    answer = (to) => (to === 'p4@example.com' ? 422 : true);
    expect(await sendQueuedConfirmations('Site')).toEqual({ sent: 2, left: 0 });
    expect(delivered).toEqual([1, 2, 3, 5].map((i) => `p${i}@example.com`));
  });
});
