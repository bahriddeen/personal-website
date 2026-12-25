import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { availableSlots, defaultBooking } from '@/lib/booking';
import { listRequests, setRequestStatus } from '@/lib/booking-requests';
import { getDb } from '@/lib/db/client';
import { getPublicSettings, getSettings, saveSettings } from '@/lib/db/queries';
import { bookingRequests } from '@/lib/db/schema';
import { defaultSettings } from '@/lib/site';
import requestRoute from '@/pages/api/admin/booking/[id]';
import bookRoute from '@/pages/api/book';
import { freshDatabase } from './db';
import { callRoute } from './http';

vi.mock('next-auth/next', () => ({ getServerSession: async () => ({ admin: true }) }));

const up = await freshDatabase('booking_requests');

const request = (over: Partial<typeof bookingRequests.$inferInsert> = {}) => ({
  name: 'Ann',
  email: 'ann@example.com',
  startsAt: new Date('2999-01-04T10:00:00Z'),
  durationMinutes: 45,
  message: 'Hello',
  ...over,
});

const form = () => ({
  name: 'Ann',
  email: 'ann@example.com',
  startsAt: availableSlots(defaultBooking, new Date())[0].toISOString(),
  visitorTimeZone: 'UTC',
  message: 'I would like to talk about a project.',
});

/** Stands in for Resend, which answers every call with this status. */
function fakeResend(status = 200) {
  const resend = vi.fn(async (_url: string, _init: { body: string }) => Response.json({}, { status }));
  vi.stubGlobal('fetch', resend);
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('NEWSLETTER_FROM', 'Owner <hello@example.com>');
  return { calls: resend.mock.calls, mail: () => JSON.parse(resend.mock.calls[0][1].body) };
}

/** Adds a request and presses a button on it in the admin, `clicks` times at once. */
async function press(status: string, over: Parameters<typeof request>[0] = {}, clicks = 1) {
  const [row] = await getDb().insert(bookingRequests).values(request(over)).returning();
  const put = () => callRoute(requestRoute, { method: 'PUT', query: { id: String(row.id) }, body: { status } });
  const answers = await Promise.all(Array.from({ length: clicks }, put));
  const [after] = await getDb().select().from(bookingRequests).where(eq(bookingRequests.id, row.id));
  return { answers: answers.map((a) => a.body), status: after.status };
}

describe.skipIf(!up)('booking requests', () => {
  beforeEach(() => getDb().execute(sql`truncate booking_requests, rate_limits, settings restart identity`));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('accepts only one of two overlapping calls, even at the same moment', async () => {
    for (let round = 0; round < 5; round++) {
      const rows = await getDb()
        .insert(bookingRequests)
        .values([request(), request({ startsAt: new Date('2999-01-04T10:30:00Z') })])
        .returning();
      const results = await Promise.all(rows.map((r) => setRequestStatus(r.id, 'accepted')));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      const accepted = await getDb().select().from(bookingRequests).where(eq(bookingRequests.status, 'accepted'));
      expect(accepted).toHaveLength(1);
      await getDb().delete(bookingRequests);
    }
  });

  it('lists unanswered requests first, so none is hidden behind newer answered ones', async () => {
    await getDb().insert(bookingRequests).values([
      request({ name: 'Waiting', createdAt: new Date('2020-01-01') }),
      request({ name: 'Declined', status: 'declined', createdAt: new Date('2021-01-01') }),
      request({ name: 'Newer', createdAt: new Date('2022-01-01') }),
    ]);
    expect((await listRequests(2)).map((r) => r.name)).toEqual(['Newer', 'Waiting']);
  });

  it('counts only complete forms against the limit', async () => {
    for (let i = 0; i < 6; i++) {
      expect((await callRoute(bookRoute, { body: { ...form(), message: 'short' } })).status).toBe(400);
    }
    expect((await callRoute(bookRoute, { body: form() })).status).toBe(200);
  });

  it('emails the owner so that Reply writes to the visitor', async () => {
    const resend = fakeResend();
    await saveSettings({ ...defaultSettings, booking: { ...defaultBooking, notifyEmail: 'hello@example.com' } });

    expect((await callRoute(bookRoute, { body: form() })).status).toBe(200);
    expect(resend.mail()).toMatchObject({
      to: 'hello@example.com',
      reply_to: 'ann@example.com',
      // Gmail ignores reply_to on mail from an address of your own, so not hello@.
      from: 'Booking <booking@example.com>',
    });
  });

  it('tells the visitor once when a call is declined, even after a double click', async () => {
    const resend = fakeResend();
    const ann = { name: 'Ann <b>', visitorTimeZone: 'America/New_York' };
    const { answers, status } = await press('declined', ann, 2);
    expect(status).toBe('declined');
    expect(answers).toContainEqual({ ok: true, emailed: true });

    expect(resend.calls).toHaveLength(1);
    expect(resend.mail()).toMatchObject({ to: 'ann@example.com', from: 'Owner <hello@example.com>' });
    expect(resend.mail().text).toContain('5:00 AM (America/New York)');
    expect(resend.mail().text).toContain('/book');
    expect(resend.mail().html).toContain('Ann &lt;b&gt;');
  });

  it('does not suggest another time while booking is closed', async () => {
    const resend = fakeResend();
    await saveSettings({ ...defaultSettings, booking: { ...defaultBooking, enabled: false } });
    await press('declined');
    expect(resend.mail().text).not.toContain('/book');
  });

  it('emails nobody about a past call or an accepted one', async () => {
    const resend = fakeResend();
    const past = await press('declined', { startsAt: new Date('2020-01-01T10:00:00Z') });
    expect(past).toEqual({ answers: [{ ok: true }], status: 'declined' });
    expect((await press('accepted')).status).toBe('accepted');
    expect(resend.calls).toHaveLength(0);
  });

  it('still declines, and says so, when the email cannot be sent', async () => {
    fakeResend(429);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await press('declined')).toEqual({ answers: [{ ok: true, emailed: false }], status: 'declined' });
  });

  it('keeps the address requests are emailed to out of public settings', async () => {
    await saveSettings({ ...defaultSettings, booking: { ...defaultBooking, notifyEmail: 'owner@example.com' } });
    expect((await getSettings()).booking.notifyEmail).toBe('owner@example.com');
    expect(JSON.stringify(await getPublicSettings())).not.toContain('owner@example.com');
  });
});
