import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { availableSlots, defaultBooking } from '@/lib/booking';
import { listRequests, setRequestStatus } from '@/lib/booking-requests';
import { getDb } from '@/lib/db/client';
import { getPublicSettings, getSettings, saveSettings } from '@/lib/db/queries';
import { bookingRequests } from '@/lib/db/schema';
import { defaultSettings } from '@/lib/site';
import bookRoute from '@/pages/api/book';
import { freshDatabase } from './db';
import { callRoute } from './http';

const up = await freshDatabase('booking_requests');

const request = (over: Partial<typeof bookingRequests.$inferInsert> = {}) => ({
  name: 'Ann',
  email: 'ann@example.com',
  startsAt: new Date('2999-01-04T10:00:00Z'),
  durationMinutes: 45,
  message: 'Hello',
  ...over,
});

describe.skipIf(!up)('booking requests', () => {
  beforeEach(() => getDb().execute(sql`truncate booking_requests, rate_limits, settings restart identity`));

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
    const [slot] = availableSlots(defaultBooking, new Date());
    const form = {
      name: 'Ann',
      email: 'ann@example.com',
      startsAt: slot.toISOString(),
      visitorTimeZone: 'UTC',
      message: 'I would like to talk about a project.',
    };
    for (let i = 0; i < 6; i++) {
      expect((await callRoute(bookRoute, { body: { ...form, message: 'short' } })).status).toBe(400);
    }
    expect((await callRoute(bookRoute, { body: form })).status).toBe(200);
  });

  it('keeps the address requests are emailed to out of public settings', async () => {
    await saveSettings({ ...defaultSettings, booking: { ...defaultBooking, notifyEmail: 'owner@example.com' } });
    expect((await getSettings()).booking.notifyEmail).toBe('owner@example.com');
    expect(JSON.stringify(await getPublicSettings())).not.toContain('owner@example.com');
  });
});
