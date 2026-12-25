import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCampaign, deleteCampaign, getCampaign, sendCampaign, updateCampaign } from '@/lib/campaigns';
import { getDb } from '@/lib/db/client';
import { campaigns, newsletterIssues, posts, subscribers } from '@/lib/db/schema';
import { listIssuePage, sendPostToSubscribers } from '@/lib/newsletter';
import newsletterRoute from '@/pages/api/admin/newsletter';
import { freshDatabase } from './db';
import { callRoute } from './http';

vi.mock('next-auth/next', () => ({ getServerSession: async () => ({ admin: true }) }));

const up = await freshDatabase('newsletter_send');

/** Stands in for Resend: refuses a call that does not fit in what is left of the day's limit. */
let quota: number;
let delivered: string[];
let keys: Array<string | undefined>;

vi.stubEnv('RESEND_API_KEY', 're_test');
vi.stubEnv('NEWSLETTER_FROM', 'Test <test@example.com>');
vi.stubGlobal('fetch', async (_url: string, init: { body: string; headers: Record<string, string> }) => {
  const body = JSON.parse(init.body) as { to: string } | Array<{ to: string }>;
  const messages = Array.isArray(body) ? body : [body];
  keys.push(init.headers['Idempotency-Key']);
  if (messages.length > quota) {
    return Response.json({ name: 'daily_quota_exceeded', message: 'Daily limit reached' }, { status: 429 });
  }
  quota -= messages.length;
  delivered.push(...messages.map((m) => m.to));
  return Response.json({ data: [] });
});

async function addSubscribers(n: number) {
  await getDb().execute(sql`
    insert into subscribers (email, token, status)
    select 'reader' || i || '@example.com', 'token' || i, 'active' from generate_series(1, ${n}::int) i`);
}

async function addPost(): Promise<number> {
  const [post] = await getDb()
    .insert(posts)
    .values({ slug: 'hello', title: 'Hello', contentMd: 'Text', status: 'published', publishedAt: new Date(0) })
    .returning();
  return post.id;
}

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);

describe.skipIf(!up)('sending to every subscriber', () => {
  beforeEach(async () => {
    quota = Infinity;
    delivered = [];
    keys = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await getDb().execute(sql`truncate posts, campaigns, subscribers, newsletter_issues restart identity cascade`);
  });

  it('continues a post where the daily limit stopped it, mailing everyone exactly once', async () => {
    await addSubscribers(250);
    const id = await addPost();

    // 130 left today: one full batch, then smaller ones until nothing fits.
    quota = 130;
    const first = await sendPostToSubscribers(id, 'Site');
    expect(first).toMatchObject({ ok: true, recipients: 130, stopped: expect.stringContaining('limit') });

    const unsent = await listIssuePage({ search: '', status: 'unsent', page: 1 });
    expect(unsent.rows).toMatchObject([{ postId: id, status: 'paused', recipients: 130 }]);

    quota = Infinity;
    expect(await sendPostToSubscribers(id, 'Site')).toEqual({ ok: true, recipients: 250, stopped: null });
    expect(delivered).toHaveLength(250);
    expect(new Set(delivered).size).toBe(250);
    expect(await sendPostToSubscribers(id, 'Site')).toMatchObject({ ok: false, status: 409 });
  });

  it('continues a post whose send was cut off, once it is clear nothing is still sending', async () => {
    await addSubscribers(150);
    const id = await addPost();
    const cutOff = { postId: id, status: 'sending' as const, recipients: 100, lastSubscriberId: 100 };

    await getDb().insert(newsletterIssues).values({ ...cutOff, updatedAt: minutesAgo(1) });
    expect(await sendPostToSubscribers(id, 'Site')).toMatchObject({ ok: false, status: 409 });
    expect(delivered).toEqual([]);

    await getDb().update(newsletterIssues).set({ updatedAt: minutesAgo(16) });
    expect(await sendPostToSubscribers(id, 'Site')).toMatchObject({ ok: true, recipients: 150 });
    expect(delivered).toHaveLength(50);
    expect(delivered[0]).toBe('reader101@example.com');
  });

  it('lets only one of two simultaneous sends through', async () => {
    await addSubscribers(3);
    const id = await addPost();
    const results = await Promise.all([sendPostToSubscribers(id, 'Site'), sendPostToSubscribers(id, 'Site')]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(delivered).toHaveLength(3);
  });

  it('keeps a post unsent when there is nobody to send it to', async () => {
    const id = await addPost();
    expect(await sendPostToSubscribers(id, 'Site')).toMatchObject({ ok: false, status: 409 });
    await addSubscribers(1);
    expect(await sendPostToSubscribers(id, 'Site')).toMatchObject({ ok: true, recipients: 1 });
  });

  it('treats rows written before progress was tracked as sent', async () => {
    await addSubscribers(1);
    const id = await addPost();
    await getDb().execute(sql`insert into newsletter_issues (post_id, recipients) values (${id}, 5)`);
    expect(await sendPostToSubscribers(id, 'Site')).toMatchObject({ ok: false, status: 409 });
    expect(delivered).toEqual([]);
  });

  it('gives a repeated batch the same key, so one with a lost answer is not delivered twice', async () => {
    await addSubscribers(2);
    const id = await addPost();
    quota = 0;
    await sendPostToSubscribers(id, 'Site');
    quota = Infinity;
    await sendPostToSubscribers(id, 'Site');
    expect(keys[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(keys.at(-1)).toBe(keys[0]);
  });

  it('continues an email the same way, and no longer lets it be edited or deleted', async () => {
    await addSubscribers(150);
    const text = { subject: 'News', preheader: '', bodyMd: 'Hello' };
    const { id } = await createCampaign(text);

    quota = 100;
    expect(await sendCampaign(id, 'Site')).toMatchObject({ ok: true, recipients: 100, stopped: expect.any(String) });
    expect((await getCampaign(id))?.status).toBe('paused');
    expect(await updateCampaign(id, { ...text, subject: 'Changed' })).toMatchObject({ ok: false, status: 409 });
    expect(await deleteCampaign(id)).toMatchObject({ ok: false, status: 409 });

    quota = Infinity;
    expect(await sendCampaign(id, 'Site')).toEqual({ ok: true, recipients: 150, stopped: null });
    expect(new Set(delivered).size).toBe(150);
    expect(delivered).toHaveLength(150);
  });

  it('leaves an email a draft when it reached nobody', async () => {
    await addSubscribers(2);
    const { id } = await createCampaign({ subject: 'News', preheader: '', bodyMd: 'Hello' });
    quota = 0;
    expect(await sendCampaign(id, 'Site')).toMatchObject({ ok: false, status: 502 });
    expect((await getCampaign(id))?.status).toBe('draft');

    // Cut off before the first batch was accepted: a draft again too, after the wait.
    await getDb().update(campaigns).set({ status: 'sending', updatedAt: minutesAgo(16) }).where(eq(campaigns.id, id));
    expect((await getCampaign(id))?.status).toBe('draft');
    expect(await deleteCampaign(id)).toEqual({ ok: true });
  });

  it('refreshes the page of a post before mailing links to it', async () => {
    await addSubscribers(1);
    const refreshed: string[] = [];
    const res = await callRoute(newsletterRoute, {
      body: { postId: await addPost() },
      onRevalidate: (path) => refreshed.push(`${path}, ${delivered.length} mailed`),
    });
    expect(res.status).toBe(200);
    expect(refreshed).toContain('/blogs/hello, 0 mailed');
    expect(delivered).toHaveLength(1);
  });

  it('skips people who unsubscribed while a send was stopped', async () => {
    await addSubscribers(3);
    const id = await addPost();
    quota = 1;
    await sendPostToSubscribers(id, 'Site');
    await getDb().update(subscribers).set({ status: 'unsubscribed' }).where(eq(subscribers.id, 2));
    quota = Infinity;
    await sendPostToSubscribers(id, 'Site');
    expect(delivered).toEqual(['reader1@example.com', 'reader3@example.com']);
  });
});
