import { randomBytes } from 'node:crypto';
import { and, asc, count, desc, eq, gt, ilike, isNull, lt, or, sql } from 'drizzle-orm';
import { clampPage, containsPattern, type ListPage, type ListQuery } from '@/lib/admin/paging';
import { STALE_SENDING_MS } from '@/lib/campaign-state';
import { getDb } from '@/lib/db/client';
import type { Post } from '@/lib/db/queries';
import { newsletterIssues, posts, subscribers } from '@/lib/db/schema';
import { EmailRefused, MAX_BATCH, emailConfigured, escapeHtml, sendEmails, type EmailMessage } from '@/lib/email';
import { emailExcerpt, renderEmailMarkdown } from '@/lib/email-markdown';
import { postPath } from '@/lib/guides';
import { SITE_URL, absoluteUrl } from '@/lib/site';

/** A pending address gets at most one confirmation email per window. */
const CONFIRM_RESEND_MS = 10 * 60 * 1000;

export type SubscriberStatus = (typeof subscribers.$inferSelect)['status'];

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function newToken(): string {
  return randomBytes(24).toString('base64url');
}

/* -------------------------------------------------------------- templates */

export function confirmUrl(token: string): string {
  return absoluteUrl(`/api/newsletter/confirm?token=${encodeURIComponent(token)}`);
}

export function unsubscribePageUrl(token: string): string {
  return absoluteUrl(`/newsletter?unsubscribe=${encodeURIComponent(token)}`);
}

/** RFC 8058 one-click endpoint, called by mail clients without opening a page. */
export function oneClickUnsubscribeUrl(token: string): string {
  return absoluteUrl(`/api/newsletter/unsubscribe?token=${encodeURIComponent(token)}`);
}

/**
 * The shared email frame: site name, white card, small footer. `preheader` is the line most
 * mail apps show after the subject in the inbox; it is hidden in the email itself.
 */
export function emailLayout(siteTitle: string, inner: string, footer: string, preheader = ''): string {
  const hidden = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(preheader)}</div>\n`
    : '';
  return `<!doctype html>
<html><body style="margin:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#27272a">
${hidden}<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<p style="margin:0 0 20px;font-size:15px;font-weight:600;color:#52525b">${escapeHtml(siteTitle)}</p>
<div style="background:#ffffff;border-radius:20px;padding:28px">${inner}</div>
<p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#71717a">${footer}</p>
</div></body></html>`;
}

const button = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:14px">${escapeHtml(label)}</a>`;

export function confirmEmail(siteTitle: string, to: string, token: string): EmailMessage {
  const link = confirmUrl(token);
  return {
    to,
    subject: `Confirm your subscription to ${siteTitle}`,
    html: emailLayout(
      siteTitle,
      `<h1 style="margin:0 0 12px;font-size:22px">One more step</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#52525b">Confirm your email and new posts will arrive in your inbox. No spam, unsubscribe any time.</p>
${button(link, 'Confirm subscription')}`,
      `If you didn't sign up at ${escapeHtml(SITE_URL)}, ignore this email and you won't hear from us again.`,
    ),
    text: `Confirm your subscription to ${siteTitle}:\n${link}\n\nIf you didn't sign up, ignore this email.`,
  };
}

/** Posts up to this many words (about a 5-minute read) are emailed whole; longer ones about half. */
export const FULL_POST_MAX_WORDS = 1000;

export type IssuePost = {
  title: string;
  description: string;
  /** Address on the site, e.g. /blogs/my-post. */
  path: string;
  /** What goes in the email, as Markdown (the plain-text part) and rendered (see preparePost). */
  bodyMd: string;
  bodyHtml: string;
  /** Only part of the post is in the email. */
  truncated: boolean;
};

/** Renders a post for email once, before it is sent to each subscriber. */
export async function preparePost(
  post: Pick<Post, 'title' | 'description' | 'slug' | 'guideCategory' | 'contentMd'>,
): Promise<IssuePost> {
  const { markdown, truncated } = emailExcerpt(post.contentMd, FULL_POST_MAX_WORDS);
  return {
    title: post.title,
    description: post.description,
    path: postPath(post),
    bodyMd: markdown,
    bodyHtml: await renderEmailMarkdown(markdown),
    truncated,
  };
}

export function postEmail(siteTitle: string, to: string, token: string, post: IssuePost): EmailMessage {
  const url = absoluteUrl(post.path);
  const host = new URL(SITE_URL).host;
  const unsubscribe = unsubscribePageUrl(token);
  const more = post.truncated
    ? `<div style="margin-top:8px">${button(url, `Continue reading on ${host}`)}</div>`
    : `<p style="margin:24px 0 0;font-size:14px;color:#71717a"><a href="${escapeHtml(url)}" style="color:#71717a">Read on ${escapeHtml(host)}</a></p>`;
  return {
    to,
    subject: post.title,
    headers: {
      'List-Unsubscribe': `<${oneClickUnsubscribeUrl(token)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: emailLayout(
      siteTitle,
      `<h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;color:#18181b">${escapeHtml(post.title)}</h1>
${post.bodyHtml}
${more}`,
      `You're getting this because you subscribed at ${escapeHtml(SITE_URL)}. <a href="${escapeHtml(unsubscribe)}" style="color:#71717a">Unsubscribe</a>.`,
      post.description,
    ),
    text: `${post.title}\n\n${post.bodyMd.trim()}\n\n${post.truncated ? 'Continue reading' : 'Read on the site'}: ${url}\n\n--\nUnsubscribe: ${unsubscribe}`,
  };
}

export type CampaignContent = {
  subject: string;
  preheader: string;
  /** Body already rendered for email (see renderEmailMarkdown). */
  html: string;
  /** The Markdown source, used as the plain-text part. */
  bodyMd: string;
};

/** A newsletter email written on its own (not a blog post), for one subscriber. */
export function campaignEmail(siteTitle: string, to: string, token: string, c: CampaignContent): EmailMessage {
  const unsubscribe = unsubscribePageUrl(token);
  return {
    to,
    subject: c.subject,
    headers: {
      'List-Unsubscribe': `<${oneClickUnsubscribeUrl(token)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    html: emailLayout(
      siteTitle,
      c.html,
      `You're getting this because you subscribed at ${escapeHtml(SITE_URL)}. <a href="${escapeHtml(unsubscribe)}" style="color:#71717a">Unsubscribe</a>.`,
      c.preheader,
    ),
    // Markdown reads fine as plain text; site links just need the full address.
    text: `${c.bodyMd.trim().replace(/\]\((\/(?!\/)[^)\s]*)\)/g, (_, path: string) => `](${absoluteUrl(path)})`)}\n\n--\nUnsubscribe: ${unsubscribe}`,
  };
}

/* ------------------------------------------------------------- operations */

/** Production without RESEND_API_KEY saves signups and sends their confirmations later. */
function canSendNow(): boolean {
  return emailConfigured() || process.env.NODE_ENV === 'development';
}

/**
 * Starts (or restarts) a subscription and emails the confirmation link. If that email cannot go
 * out, the signup waits for "Send confirmation emails" in the admin. Callers answer the visitor
 * the same way whatever happens here, so the form never reveals who is on the list.
 */
export async function subscribe(rawEmail: string, siteTitle: string): Promise<void> {
  const db = getDb();
  const email = normalizeEmail(rawEmail);
  const now = new Date();
  const sendNow = canSendNow();
  const [existing] = await db.select().from(subscribers).where(eq(subscribers.email, email)).limit(1);

  if (existing?.status === 'active') return;
  if (
    existing?.status === 'pending' &&
    existing.confirmSentAt &&
    now.getTime() - existing.confirmSentAt.getTime() < CONFIRM_RESEND_MS
  ) {
    return;
  }

  const confirmSentAt = sendNow ? now : null;
  let token: string;
  if (existing) {
    token = existing.status === 'pending' ? existing.token : newToken();
    await db
      .update(subscribers)
      .set({ status: 'pending', token, confirmSentAt, unsubscribedAt: null })
      .where(eq(subscribers.id, existing.id));
  } else {
    token = newToken();
    const inserted = await db
      .insert(subscribers)
      .values({ email, token, status: 'pending', confirmSentAt })
      .onConflictDoNothing({ target: subscribers.email })
      .returning({ id: subscribers.id });
    if (inserted.length === 0) {
      // A simultaneous signup (a double click, two tabs) stored this address first, with its own
      // token. Mailing ours would send a confirmation link that matches nobody, so leave the
      // other request to send the email.
      return;
    }
  }
  if (!sendNow) return;
  try {
    await sendEmails([confirmEmail(siteTitle, email, token)]);
  } catch (err) {
    console.error('[newsletter] confirmation not sent, the signup is waiting in the admin', err);
    await db.update(subscribers).set({ confirmSentAt: null }).where(eq(subscribers.token, token));
  }
}

/** Signups whose confirmation email could not be sent yet (email not set up, or it failed). */
export async function countQueuedConfirmations(): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(subscribers)
    .where(and(eq(subscribers.status, 'pending'), isNull(subscribers.confirmSentAt)));
  return Number(row?.n ?? 0);
}

/**
 * Sends the confirmation email to every queued signup. One by one, each marked as it goes, so
 * stopping part-way repeats nobody. Returns how many went out and how many are still waiting.
 */
export async function sendQueuedConfirmations(siteTitle: string): Promise<{ sent: number; left: number }> {
  const db = getDb();
  const queued = await db
    .select({ id: subscribers.id, email: subscribers.email, token: subscribers.token })
    .from(subscribers)
    .where(and(eq(subscribers.status, 'pending'), isNull(subscribers.confirmSentAt)))
    .orderBy(asc(subscribers.id));
  let sent = 0;
  let done = 0;
  for (const s of queued) {
    try {
      await sendEmails([confirmEmail(siteTitle, s.email, s.token)]);
      sent++;
    } catch (err) {
      console.error('[newsletter] confirmation not sent', err);
      // An address that is refused leaves the queue as well. Anything else (the sending limit, an
      // outage) would stop the next one too.
      if (!(err instanceof EmailRefused && err.badMessage)) break;
    }
    await db.update(subscribers).set({ confirmSentAt: new Date() }).where(eq(subscribers.id, s.id));
    done++;
  }
  return { sent, left: queued.length - done };
}

/** Returns false when the token matches nobody or the address has since unsubscribed. */
export async function confirmSubscription(token: string): Promise<boolean> {
  if (!token) return false;
  const db = getDb();
  const [row] = await db.select().from(subscribers).where(eq(subscribers.token, token)).limit(1);
  if (!row || row.status === 'unsubscribed') return false;
  if (row.status === 'pending') {
    await db
      .update(subscribers)
      .set({ status: 'active', confirmedAt: new Date() })
      .where(eq(subscribers.id, row.id));
  }
  return true;
}

/** Idempotent: unsubscribing twice still succeeds. Returns false for an unknown token. */
export async function unsubscribe(token: string): Promise<boolean> {
  if (!token) return false;
  const db = getDb();
  const [row] = await db.select().from(subscribers).where(eq(subscribers.token, token)).limit(1);
  if (!row) return false;
  if (row.status !== 'unsubscribed') {
    await db
      .update(subscribers)
      .set({ status: 'unsubscribed', unsubscribedAt: new Date() })
      .where(eq(subscribers.id, row.id));
  }
  return true;
}

/* ------------------------------------------------------------------ admin */

export type SubscriberCounts = Record<SubscriberStatus, number>;

export async function subscriberCounts(): Promise<SubscriberCounts> {
  const rows = await getDb()
    .select({ status: subscribers.status, n: count() })
    .from(subscribers)
    .groupBy(subscribers.status);
  const counts: SubscriberCounts = { pending: 0, active: 0, unsubscribed: 0 };
  for (const r of rows) counts[r.status] = Number(r.n);
  return counts;
}

export type SubscriberRow = {
  id: number;
  email: string;
  status: SubscriberStatus;
  createdAt: string;
};

export const SUBSCRIBER_PAGE_SIZE = 50;
/** Search text is cut to this length; no email address is longer. */
const MAX_SEARCH = 254;

export type SubscriberQuery = {
  /** Part of an email address, matched anywhere and ignoring case. Empty matches all. */
  search: string;
  status: SubscriberStatus | 'all';
  /** 1-based. */
  page: number;
};

const STATUSES: readonly SubscriberStatus[] = ['pending', 'active', 'unsubscribed'];

/** Read a list query from URL parameters, falling back to safe defaults for anything odd. */
export function parseSubscriberQuery(params: Record<string, string | string[] | undefined>): SubscriberQuery {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
  const status = one(params.status);
  const page = Number(one(params.page));
  return {
    search: one(params.q).trim().slice(0, MAX_SEARCH),
    status: (STATUSES as readonly string[]).includes(status) ? (status as SubscriberStatus) : 'all',
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

export { containsPattern };

function subscriberFilter(q: Pick<SubscriberQuery, 'search' | 'status'>) {
  return and(
    q.status === 'all' ? undefined : eq(subscribers.status, q.status),
    q.search ? ilike(subscribers.email, containsPattern(q.search)) : undefined,
  );
}

export type SubscriberPage = SubscriberQuery & {
  rows: SubscriberRow[];
  /** How many subscribers match, across all pages. */
  total: number;
  pageSize: number;
};

/** One page of subscribers, newest first. A page past the end comes back as the last page. */
export async function listSubscribers(query: SubscriberQuery): Promise<SubscriberPage> {
  const db = getDb();
  const where = subscriberFilter(query);
  const [{ n }] = await db.select({ n: count() }).from(subscribers).where(where);
  const total = Number(n);
  const lastPage = Math.max(1, Math.ceil(total / SUBSCRIBER_PAGE_SIZE));
  const page = Math.min(query.page, lastPage);
  const rows = await db
    .select({ id: subscribers.id, email: subscribers.email, status: subscribers.status, createdAt: subscribers.createdAt })
    .from(subscribers)
    .where(where)
    .orderBy(desc(subscribers.createdAt), desc(subscribers.id))
    .limit(SUBSCRIBER_PAGE_SIZE)
    .offset((page - 1) * SUBSCRIBER_PAGE_SIZE);
  return {
    ...query,
    page,
    total,
    pageSize: SUBSCRIBER_PAGE_SIZE,
    rows: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  };
}

/** Every subscriber matching the filter, newest first, for the CSV export. */
export async function exportSubscribers(
  query: Pick<SubscriberQuery, 'search' | 'status'>,
): Promise<Array<SubscriberRow & { confirmedAt: string | null; unsubscribedAt: string | null }>> {
  const rows = await getDb()
    .select()
    .from(subscribers)
    .where(subscriberFilter(query))
    .orderBy(desc(subscribers.createdAt), desc(subscribers.id));
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    confirmedAt: r.confirmedAt?.toISOString() ?? null,
    unsubscribedAt: r.unsubscribedAt?.toISOString() ?? null,
  }));
}

/**
 * One CSV field. Quoted when needed, and a leading = + - @ (or tab/CR) is neutralised so a
 * spreadsheet never runs a cell as a formula.
 */
export function csvField(value: string | number | null): string {
  let v = value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export type IssueRow = {
  postId: number;
  title: string;
  slug: string;
  publishedAt: string | null;
  /** null: never sent. "paused" and "sending" have reached `recipients` people so far. */
  status: (typeof newsletterIssues.$inferSelect)['status'] | null;
  sentAt: string | null;
  recipients: number;
};

export const ISSUE_FILTERS = ['unsent', 'sent', 'all'] as const;
export type IssueFilter = (typeof ISSUE_FILTERS)[number];
export const ISSUE_PAGE_SIZE = 10;

const isPublicPost = and(eq(posts.status, 'published'), sql`${posts.publishedAt} <= now()`);
const wasSent = eq(newsletterIssues.status, 'sent');
/** Includes a post that has only reached some subscribers. */
const notSent = sql`${newsletterIssues.status} is distinct from 'sent'`;

/**
 * Public posts, newest first, with when (if ever) each was emailed; a page at a time, so the
 * list stays short however many posts there are. "unsent" is what can still be sent.
 */
export async function listIssuePage(query: ListQuery<IssueFilter>): Promise<ListPage<IssueRow, IssueFilter>> {
  const db = getDb();
  const where = and(
    isPublicPost,
    query.status === 'sent' ? wasSent : query.status === 'unsent' ? notSent : undefined,
    query.search ? ilike(posts.title, containsPattern(query.search)) : undefined,
  );
  const joined = () => db.select({ n: count() }).from(posts).leftJoin(newsletterIssues, eq(newsletterIssues.postId, posts.id));
  const [[{ n }], [counts]] = await Promise.all([
    joined().where(where),
    db
      .select({
        all: sql<number>`count(*)::int`,
        sent: sql<number>`(count(*) filter (where ${wasSent}))::int`,
        unsent: sql<number>`(count(*) filter (where ${notSent}))::int`,
      })
      .from(posts)
      .leftJoin(newsletterIssues, eq(newsletterIssues.postId, posts.id))
      .where(isPublicPost),
  ]);
  const total = Number(n);
  const page = clampPage(query.page, total, ISSUE_PAGE_SIZE);
  const rows = await db
    .select({
      postId: posts.id,
      title: posts.title,
      slug: posts.slug,
      publishedAt: posts.publishedAt,
      status: newsletterIssues.status,
      sentAt: newsletterIssues.sentAt,
      recipients: newsletterIssues.recipients,
    })
    .from(posts)
    .leftJoin(newsletterIssues, eq(newsletterIssues.postId, posts.id))
    .where(where)
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(ISSUE_PAGE_SIZE)
    .offset((page - 1) * ISSUE_PAGE_SIZE);
  return {
    ...query,
    page,
    total,
    pageSize: ISSUE_PAGE_SIZE,
    counts,
    rows: rows.map((r) => ({
      postId: r.postId,
      title: r.title,
      slug: r.slug,
      publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
      status: r.status,
      sentAt: r.sentAt ? r.sentAt.toISOString() : null,
      recipients: r.recipients ?? 0,
    })),
  };
}

export type SendResult =
  /** `stopped` says why some subscribers have not been reached yet; sending again continues. */
  | { ok: true; recipients: number; stopped: string | null }
  | { ok: false; status: 400 | 404 | 409 | 502; error: string };

/**
 * Emails everyone active after `from.lastSubscriberId`, in id order, and saves how far it got
 * after every accepted batch. However a send ends (email limit, timeout, crash), the next one
 * picks up at the first person who has not been mailed.
 */
export async function sendToSubscribers(
  from: { recipients: number; lastSubscriberId: number },
  message: (to: { email: string; token: string }) => EmailMessage,
  save: (progress: {
    status: 'sending' | 'paused' | 'sent';
    recipients: number;
    lastSubscriberId: number;
    updatedAt: Date;
    sentAt?: Date;
  }) => Promise<unknown>,
): Promise<SendResult> {
  let { recipients, lastSubscriberId } = from;
  let size = MAX_BATCH;
  try {
    for (;;) {
      const batch = await getDb()
        .select({ id: subscribers.id, email: subscribers.email, token: subscribers.token })
        .from(subscribers)
        .where(and(eq(subscribers.status, 'active'), gt(subscribers.id, lastSubscriberId)))
        .orderBy(asc(subscribers.id))
        .limit(size);
      if (batch.length === 0) break;
      try {
        await sendEmails(batch.map(message), { once: true });
      } catch (err) {
        // A batch bigger than what is left of the limit is refused whole, so try a smaller one.
        if (!(err instanceof EmailRefused && err.overLimit) || batch.length === 1) throw err;
        size = Math.floor(batch.length / 2);
        continue;
      }
      recipients += batch.length;
      lastSubscriberId = batch[batch.length - 1].id;
      await save({ status: 'sending', recipients, lastSubscriberId, updatedAt: new Date() });
    }
    const now = new Date();
    await save({ status: 'sent', recipients, lastSubscriberId, updatedAt: now, sentAt: now });
    return { ok: true, recipients, stopped: null };
  } catch (err) {
    console.error(`[newsletter] send stopped after ${recipients}`, err);
    await save({ status: 'paused', recipients, lastSubscriberId, updatedAt: new Date() });
    const why =
      err instanceof EmailRefused && err.overLimit
        ? "your Resend plan's sending limit is used up (the free plan allows 100 emails a day and starts again at midnight UTC)."
        : 'the email service did not accept the rest. The server log has the details.';
    if (recipients === 0) return { ok: false, status: 502, error: `Nothing was sent: ${why}` };
    return {
      ok: true,
      recipients,
      stopped: `Sent to ${recipients} so far, then stopped: ${why} Continue later to reach the others; nobody gets it twice.`,
    };
  }
}

/** A "sending" row untouched since this moment was cut off (see lib/campaign-state.ts). */
export const staleBefore = () => new Date(Date.now() - STALE_SENDING_MS);

export const NO_SUBSCRIBERS = 'There are no active subscribers to send to yet.';

/**
 * Emails a public post to every active subscriber, or to the ones an earlier, stopped send did
 * not reach. The row is claimed first, so two clicks (or two tabs) cannot both send.
 */
export async function sendPostToSubscribers(postId: number, siteTitle: string): Promise<SendResult> {
  const db = getDb();
  const [post] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, postId), isPublicPost))
    .limit(1);
  if (!post) return { ok: false, status: 404, error: 'That post is not published yet.' };
  if ((await subscriberCounts()).active === 0) return { ok: false, status: 409, error: NO_SUBSCRIBERS };

  const [claimed] = await db
    .insert(newsletterIssues)
    .values({ postId, status: 'sending' })
    .onConflictDoUpdate({
      target: newsletterIssues.postId,
      set: { status: 'sending', updatedAt: new Date() },
      setWhere: or(
        eq(newsletterIssues.status, 'paused'),
        and(eq(newsletterIssues.status, 'sending'), lt(newsletterIssues.updatedAt, staleBefore())),
      ),
    })
    .returning();
  if (!claimed) {
    return { ok: false, status: 409, error: 'This post has already been sent, or is being sent right now.' };
  }

  const content = await preparePost(post);
  return sendToSubscribers(
    claimed,
    (s) => postEmail(siteTitle, s.email, s.token, content),
    (progress) => db.update(newsletterIssues).set(progress).where(eq(newsletterIssues.postId, postId)),
  );
}
