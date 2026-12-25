import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultBooking } from '@/lib/booking';
import { getDb } from '@/lib/db/client';
import { getPublicSettings, getSettings, saveSettings } from '@/lib/db/queries';
import { defaultSettings } from '@/lib/site';
import { freshDatabase } from './db';

const up = await freshDatabase('booking_requests');

describe.skipIf(!up)('booking requests', () => {
  beforeEach(() => getDb().execute(sql`truncate booking_requests, rate_limits, settings restart identity`));

  it('keeps the address requests are emailed to out of public settings', async () => {
    await saveSettings({ ...defaultSettings, booking: { ...defaultBooking, notifyEmail: 'owner@example.com' } });
    expect((await getSettings()).booking.notifyEmail).toBe('owner@example.com');
    expect(JSON.stringify(await getPublicSettings())).not.toContain('owner@example.com');
  });
});
