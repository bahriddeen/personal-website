/**
 * Newsletter emails written on their own (announcements, updates, offers): not blog posts and
 * never shown on the site. Drafted and sent from Admin → Newsletter to every active subscriber.
 */
import { and, count, desc, eq, ilike, lt, ne, or, sql } from 'drizzle-orm';
import { clampPage, containsPattern, type ListPage, type ListQuery } from '@/lib/admin/paging';
import { isStaleSending } from '@/lib/campaign-state';
import { getDb } from '@/lib/db/client';
import { CAMPAIGN_STATUSES, campaigns, subscribers } from '@/lib/db/schema';
import { sendEmails } from '@/lib/email';
import { renderEmailMarkdown } from '@/lib/email-markdown';
import { NO_SUBSCRIBERS, campaignEmail, sendToSubscribers, staleBefore, type SendResult } from '@/lib/newsletter';

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export type Campaign = {
  id: number;
  subject: string;
  preheader: string;
  bodyMd: string;
  status: CampaignStatus;
  recipients: number;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CampaignSummary = Omit<Campaign, 'bodyMd' | 'preheader'>;

export type CampaignInput = { subject: string; preheader: string; bodyMd: string };

type Row = typeof campaigns.$inferSelect;

/** A send that was cut off is shown as stopped part-way, or as a draft if nobody has it yet. */
const shownStatus = (r: Pick<Row, 'status' | 'recipients' | 'updatedAt'>): CampaignStatus =>
  isStaleSending(r) ? (r.recipients > 0 ? 'paused' : 'draft') : r.status;

function toCampaign(r: Row): Campaign {
  return {
    id: r.id,
    subject: r.subject,
    preheader: r.preheader,
    bodyMd: r.bodyMd,
    status: shownStatus(r),
    recipients: r.recipients,
    sentAt: r.sentAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export const CAMPAIGN_FILTERS = ['all', 'draft', 'sent'] as const;
export type CampaignFilter = (typeof CAMPAIGN_FILTERS)[number];
export const CAMPAIGN_PAGE_SIZE = 10;

/** "sent" includes one still going out, or stopped part-way. */
const isSentOrSending = ne(campaigns.status, 'draft');

/** Emails newest-touched first, a page at a time, matching the subject. */
export async function listCampaignPage(
  query: ListQuery<CampaignFilter>,
): Promise<ListPage<CampaignSummary, CampaignFilter>> {
  const db = getDb();
  const where = and(
    query.status === 'draft' ? eq(campaigns.status, 'draft') : query.status === 'sent' ? isSentOrSending : undefined,
    query.search ? ilike(campaigns.subject, containsPattern(query.search)) : undefined,
  );
  const [[{ n }], [counts]] = await Promise.all([
    db.select({ n: count() }).from(campaigns).where(where),
    db
      .select({
        all: sql<number>`count(*)::int`,
        draft: sql<number>`(count(*) filter (where ${eq(campaigns.status, 'draft')}))::int`,
        sent: sql<number>`(count(*) filter (where ${isSentOrSending}))::int`,
      })
      .from(campaigns),
  ]);
  const total = Number(n);
  const page = clampPage(query.page, total, CAMPAIGN_PAGE_SIZE);
  const rows = await db
    .select({
      id: campaigns.id,
      subject: campaigns.subject,
      status: campaigns.status,
      recipients: campaigns.recipients,
      sentAt: campaigns.sentAt,
      createdAt: campaigns.createdAt,
      updatedAt: campaigns.updatedAt,
    })
    .from(campaigns)
    .where(where)
    .orderBy(desc(campaigns.updatedAt), desc(campaigns.id))
    .limit(CAMPAIGN_PAGE_SIZE)
    .offset((page - 1) * CAMPAIGN_PAGE_SIZE);
  return {
    ...query,
    page,
    total,
    pageSize: CAMPAIGN_PAGE_SIZE,
    counts,
    rows: rows.map((r) => ({
      ...r,
      status: shownStatus(r),
      sentAt: r.sentAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
  };
}

export async function getCampaign(id: number): Promise<Campaign | null> {
  const [row] = await getDb().select().from(campaigns).where(eq(campaigns.id, id)).limit(1);
  return row ? toCampaign(row) : null;
}

export async function createCampaign(input: CampaignInput): Promise<Campaign> {
  const [row] = await getDb().insert(campaigns).values(input).returning();
  return toCampaign(row);
}

export type CampaignResult =
  | { ok: true; campaign: Campaign }
  | { ok: false; status: 400 | 404 | 409; error: string };

const GONE = 'This email no longer exists.';
const LOCKED = 'This email has already been sent, so it can no longer be changed.';

/** A send that was cut off (see lib/campaign-state.ts). */
const isCutOff = () => and(eq(campaigns.status, 'sending'), lt(campaigns.updatedAt, staleBefore()));

/**
 * Emails that can still be changed or deleted: drafts, and ones cut off before reaching anyone.
 * The database decides, in the same statement that changes the row.
 */
const isOpen = () => or(eq(campaigns.status, 'draft'), and(isCutOff(), eq(campaigns.recipients, 0)));

/** Only drafts can be edited: once an email has gone out, it stays as it was sent. */
export async function updateCampaign(id: number, input: CampaignInput): Promise<CampaignResult> {
  const [row] = await getDb()
    .update(campaigns)
    // An interrupted send goes back to being a draft once it is edited.
    .set({ ...input, status: 'draft', updatedAt: new Date() })
    .where(and(eq(campaigns.id, id), isOpen()))
    .returning();
  if (row) return { ok: true, campaign: toCampaign(row) };
  return (await getCampaign(id))
    ? { ok: false, status: 409, error: LOCKED }
    : { ok: false, status: 404, error: GONE };
}

/** Only drafts can be deleted; sent emails stay as a record of what subscribers received. */
export async function deleteCampaign(id: number): Promise<{ ok: true } | { ok: false; status: 404 | 409; error: string }> {
  const rows = await getDb()
    .delete(campaigns)
    .where(and(eq(campaigns.id, id), isOpen()))
    .returning({ id: campaigns.id });
  if (rows.length > 0) return { ok: true };
  return (await getCampaign(id))
    ? { ok: false, status: 409, error: 'Sent emails are kept as a record and cannot be deleted.' }
    : { ok: false, status: 404, error: GONE };
}

/** Why a campaign cannot be sent yet, or null when it is ready. */
export function sendProblem(c: Pick<Campaign, 'subject' | 'bodyMd'>): string | null {
  if (!c.subject.trim()) return 'Add a subject before sending.';
  if (!c.bodyMd.trim()) return 'Write the email before sending.';
  return null;
}

export async function countActiveSubscribers(): Promise<number> {
  const [row] = await getDb().select({ n: count() }).from(subscribers).where(eq(subscribers.status, 'active'));
  return Number(row?.n ?? 0);
}

/**
 * Emails a draft to every active subscriber, or continues one that stopped part-way. It is
 * claimed first (→ sending in one statement), so two clicks or two tabs cannot both send. If it
 * reaches nobody it goes back to being a draft.
 */
export async function sendCampaign(id: number, siteTitle: string): Promise<SendResult> {
  const db = getDb();
  const current = await getCampaign(id);
  if (!current) return { ok: false, status: 404, error: GONE };
  if (current.status === 'sent') return { ok: false, status: 409, error: 'This email has already been sent.' };
  const problem = sendProblem(current);
  if (problem) return { ok: false, status: 400, error: problem };
  if ((await countActiveSubscribers()) === 0) return { ok: false, status: 409, error: NO_SUBSCRIBERS };

  const [claimed] = await db
    .update(campaigns)
    .set({ status: 'sending', updatedAt: new Date() })
    .where(and(eq(campaigns.id, id), or(eq(campaigns.status, 'draft'), eq(campaigns.status, 'paused'), isCutOff())))
    .returning();
  if (!claimed) return { ok: false, status: 409, error: 'This email is already being sent.' };

  // Send exactly what was claimed, even if the draft was saved again a moment earlier.
  const { subject, preheader, bodyMd } = claimed;
  const html = await renderEmailMarkdown(bodyMd);
  return sendToSubscribers(
    claimed,
    (s) => campaignEmail(siteTitle, s.email, s.token, { subject, preheader, bodyMd, html }),
    ({ status, ...progress }) =>
      db
        .update(campaigns)
        .set({ ...progress, status: status === 'paused' && progress.recipients === 0 ? 'draft' : status })
        .where(eq(campaigns.id, id)),
  );
}

/**
 * Sends the saved version to one address, with "[Test]" before the subject. Changes nothing.
 * The unsubscribe link in a test points nowhere real, since the address may not be subscribed.
 */
export async function sendCampaignTest(
  id: number,
  to: string,
  siteTitle: string,
): Promise<{ ok: true } | { ok: false; status: 400 | 404; error: string }> {
  const c = await getCampaign(id);
  if (!c) return { ok: false, status: 404, error: GONE };
  const problem = sendProblem(c);
  if (problem) return { ok: false, status: 400, error: problem };
  const html = await renderEmailMarkdown(c.bodyMd);
  await sendEmails([
    campaignEmail(siteTitle, to, 'test', { subject: `[Test] ${c.subject}`, preheader: c.preheader, bodyMd: c.bodyMd, html }),
  ]);
  return { ok: true };
}
