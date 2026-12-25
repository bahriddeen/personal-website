/**
 * Whether an email stuck in "sending" was cut off. Free of server imports, so the admin
 * screens can use it too.
 *
 * Sending claims an email (draft → sending) before the first message goes out and marks it
 * "sent" after the last one. If the server stops in between (a timeout, a crash, a deploy),
 * nothing ever moves it on, and without a way out it could not be edited, deleted or sent again.
 * No send runs anywhere near this long, so an email that has been "sending" for longer was
 * interrupted and is treated as a draft again.
 */
export const STALE_SENDING_MS = 15 * 60_000;

export function isStaleSending(
  campaign: { status: string; updatedAt: string | Date },
  now: number = Date.now(),
): boolean {
  return campaign.status === 'sending' && now - new Date(campaign.updatedAt).getTime() > STALE_SENDING_MS;
}
