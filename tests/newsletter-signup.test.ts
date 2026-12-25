import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db/client';
import { countQueuedConfirmations, sendQueuedConfirmations } from '@/lib/newsletter';
import confirmRoute from '@/pages/api/newsletter/confirm';
import subscribeRoute from '@/pages/api/newsletter/subscribe';
import { freshDatabase } from './db';
import { callRoute } from './http';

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

const signUp = (email: string, ip?: string) => callRoute(subscribeRoute, { body: { email }, ip });

describe.skipIf(!up)('newsletter signup', () => {
  beforeEach(async () => {
    answer = () => true;
    delivered = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await getDb().execute(sql`truncate subscribers, rate_limits restart identity cascade`);
  });

  it('keeps a signup whose email could not be sent, without the visitor being told apart', async () => {
    await getDb().execute(sql`insert into subscribers (email, token, status) values ('member@example.com', 't', 'active')`);

    answer = () => 500;
    const failed = await signUp('new@example.com');
    expect(failed).toEqual(await signUp('member@example.com'));
    expect(failed.status).toBe(200);
    expect(await countQueuedConfirmations()).toBe(1);

    // Trying again at once is not mistaken for a repeat of an email that went out.
    answer = () => true;
    expect(await signUp('new@example.com')).toEqual(failed);
    expect(delivered).toEqual(['new@example.com']);
    expect(await countQueuedConfirmations()).toBe(0);
  });

  it('takes as long to answer someone already subscribed, so the wait gives nothing away', async () => {
    await getDb().execute(sql`insert into subscribers (email, token, status) values ('on@example.com', 't', 'active')`);
    const started = performance.now();
    expect((await signUp('on@example.com')).status).toBe(200);
    expect(performance.now() - started).toBeGreaterThan(450);
  });

  it('counts only real signups against the limit, not mistyped addresses', async () => {
    for (let i = 0; i < 6; i++) expect((await signUp('not an email')).status).toBe(400);
    const five = await Promise.all([0, 1, 2, 3, 4].map((i) => signUp(`v${i}@example.com`)));
    expect(five.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect((await signUp('v6@example.com')).status).toBe(429);
  });

  it('does not call a good confirmation link invalid while the database is failing', async () => {
    const open = async () =>
      (await callRoute(confirmRoute, { method: 'GET', query: { token: 'x' } })).headers.location;
    expect(await open()).toBe('/newsletter?status=invalid');
    await getDb().execute(sql`alter table subscribers rename to subscribers_away`);
    try {
      expect(await open()).toBe('/newsletter?status=error');
    } finally {
      await getDb().execute(sql`alter table subscribers_away rename to subscribers`);
    }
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
