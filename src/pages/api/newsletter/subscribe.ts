import { setTimeout as wait } from 'node:timers/promises';
import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';
import { getSettings } from '@/lib/db/queries';
import { normalizeEmail, subscribe } from '@/lib/newsletter';
import { consume, limitByIp } from '@/lib/rate-limit';
import { sameOrigin } from '@/lib/request-security';

// A signup is one short email address; refuse anything larger before parsing it.
export const config = { api: { bodyParser: { sizeLimit: '4kb' } } };

const bodySchema = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  /** Honeypot: hidden from people, filled in by naive bots. */
  company: z.string().max(200).optional(),
});

/** One answer for every outcome, so the form does not reveal who is on the list. */
const DONE = {
  ok: true,
  message:
    'Check your inbox for a link to confirm your subscription. If it is not there yet, it will follow.',
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Cross-site request refused.' });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email address.' });
  // Pretend success so bots learn nothing.
  if (parsed.data.company) return res.status(200).json(DONE);

  try {
    // Signup sends an email to whatever address is typed in, so it is the one public endpoint
    // that could be turned into a spam relay: cap it per caller, per address and overall. Only
    // complete signups count, so a visitor's typos do not lock them out.
    if (!(await limitByIp(req, res, { bucket: 'subscribe', max: 5, windowMs: 10 * 60_000 })))
      return;
    const overall = await consume(
      { bucket: 'subscribe-all', max: 200, windowMs: 60 * 60_000 },
      'all',
    );
    if (!overall.ok) {
      res.setHeader('Retry-After', String(overall.retryAfterSeconds));
      return res.status(429).json({ error: 'Signups are busy right now. Please try again later.' });
    }
  } catch (err) {
    console.error('[newsletter] rate limit failed', err);
    return res
      .status(500)
      .json({ error: 'Could not subscribe you right now. Please try again later.' });
  }

  try {
    // At most three emails a day to any one address, whoever asks. Answered like a success so
    // the form still reveals nothing about who is on the list.
    const perAddress = await consume(
      { bucket: 'subscribe-email', max: 3, windowMs: 24 * 60 * 60_000 },
      normalizeEmail(parsed.data.email),
    );
    if (!perAddress.ok) return res.status(200).json(DONE);
    const site = await getSettings();
    // An address already on the list needs no email, and a quicker answer would give that away.
    // shortcut: an email that takes over half a second still shows, send it after answering then.
    await Promise.all([subscribe(parsed.data.email, site.title), wait(500)]);
    return res.status(200).json(DONE);
  } catch (err) {
    console.error('[newsletter] subscribe failed', err);
    return res
      .status(500)
      .json({ error: 'Could not subscribe you right now. Please try again later.' });
  }
}
