import type { NextApiRequest, NextApiResponse } from 'next';
import { bookingRequestSchema } from '@/lib/admin/validation';
import { createRequest } from '@/lib/booking-requests';
import { getSettings } from '@/lib/db/queries';
import { consume, limitByIp } from '@/lib/rate-limit';
import { sameOrigin } from '@/lib/request-security';

// A request is a name, an email and a short message.
export const config = { api: { bodyParser: { sizeLimit: '16kb' } } };

const DONE = { ok: true };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Cross-site request refused.' });

  const parsed = bookingRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return res.status(400).json({ error: issue.message, field: issue.path[0] ?? null });
  }
  const { company, startsAt, ...rest } = parsed.data;
  // Pretend success so bots learn nothing.
  if (company) return res.status(200).json(DONE);

  try {
    // Each request stores a row and emails the owner, so cap it per caller and overall. Only
    // complete ones count, so a visitor's typos do not lock them out.
    if (!(await limitByIp(req, res, { bucket: 'book', max: 5, windowMs: 60 * 60_000 }))) return;
    const overall = await consume(
      { bucket: 'book-all', max: 100, windowMs: 24 * 60 * 60_000 },
      'all',
    );
    if (!overall.ok) {
      res.setHeader('Retry-After', String(overall.retryAfterSeconds));
      return res
        .status(429)
        .json({ error: 'Requests are paused for today. Please try again tomorrow.' });
    }
  } catch (err) {
    console.error('[booking] rate limit failed', err);
    return res
      .status(500)
      .json({ error: 'Could not send your request right now. Please try again later.' });
  }

  try {
    const site = await getSettings();
    const result = await createRequest({ ...rest, startsAt: new Date(startsAt) }, site);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.status(200).json(DONE);
  } catch (err) {
    console.error('[booking] request failed', err);
    return res
      .status(500)
      .json({ error: 'Could not send your request right now. Please try again later.' });
  }
}
