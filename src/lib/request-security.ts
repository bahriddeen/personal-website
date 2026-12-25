import type { NextApiRequest } from 'next';

/**
 * A browser sends Origin on every cross-origin and every non-GET fetch; for a state-changing
 * request it must name this site. A request with no Origin (curl, a script) is refused.
 */
export function sameOrigin(req: Pick<NextApiRequest, 'headers'>): boolean {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

/**
 * The caller's address, for rate limiting only (never for access control). On Vercel the
 * platform sets x-real-ip / x-forwarded-for itself and discards client-supplied values; on a
 * host without such a proxy these headers are forgeable and the limit degrades to best effort.
 */
export function clientIp(req: Pick<NextApiRequest, 'headers' | 'socket'>): string {
  const real = first(req.headers['x-real-ip']);
  if (real) return real;
  const forwarded = first(req.headers['x-forwarded-for']).split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return req.socket?.remoteAddress ?? 'unknown';
}
