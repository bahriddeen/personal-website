/**
 * Whether a send stuck in "sending" was cut off.
 *
 * Sending claims an email (draft → sending) before the first message goes out, saves its
 * progress after every batch, and marks it "sent" after the last one. If the server stops in
 * between (a timeout, a crash, a deploy), nothing moves it on. No single batch takes anywhere
 * near this long, so one without progress for longer was interrupted and may be continued.
 */
export const STALE_SENDING_MS = 15 * 60_000;

export function isStaleSending(
  campaign: { status: string; updatedAt: string | Date },
  now: number = Date.now(),
): boolean {
  return campaign.status === 'sending' && now - new Date(campaign.updatedAt).getTime() > STALE_SENDING_MS;
}
