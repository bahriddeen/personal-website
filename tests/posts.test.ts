import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { pagesToRefresh } from '@/lib/admin/posts';
import { getDb } from '@/lib/db/client';
import { createPost, getRedirect, updatePost, type PostInput } from '@/lib/db/queries';
import { freshDatabase } from './db';

const up = await freshDatabase('posts');

const PAST = new Date('2020-01-01T00:00:00Z');
const FUTURE = new Date('2999-01-01T00:00:00Z');

describe('pages to refresh after a post changed', () => {
  const live = { slug: 'live', status: 'published' as const, publishedAt: PAST.toISOString() };
  const scheduled = { ...live, slug: 'later', publishedAt: FUTURE.toISOString() };
  const draft = { ...live, slug: 'draft', status: 'draft' as const };

  it('never builds the page of a post that is not public, which would cache a 404', () => {
    expect(pagesToRefresh(scheduled)).toEqual([]);
    expect(pagesToRefresh(draft, scheduled)).toEqual([]);
  });

  it('covers a public post, its old address, and one that stopped being public', () => {
    expect(pagesToRefresh(live)).toEqual(['/blogs', '/blogs/live']);
    expect(pagesToRefresh(live, { ...live, slug: 'renamed' })).toEqual(['/blogs', '/blogs/live', '/blogs/renamed']);
    expect(pagesToRefresh(live, draft)).toEqual(['/blogs', '/blogs/live']);
  });
});

const input = (over: Partial<PostInput> = {}): PostInput => ({
  title: 'T',
  slug: 'first',
  description: '',
  contentMd: 'x',
  coverUrl: null,
  tags: [],
  status: 'published',
  publishedAt: PAST,
  ...over,
});

describe.skipIf(!up)('posts in the database', () => {
  beforeEach(() => getDb().execute(sql`truncate posts, redirects restart identity cascade`));

  it('redirects an old address only while the post it moved to is public', async () => {
    const { id } = await createPost(input({ status: 'draft', publishedAt: null }));
    await updatePost(id, input({ slug: 'secret-name', status: 'draft', publishedAt: null }));
    expect(await getRedirect('first')).toBeNull();
    await updatePost(id, input({ slug: 'secret-name', publishedAt: FUTURE }));
    expect(await getRedirect('first')).toBeNull();
    await updatePost(id, input({ slug: 'secret-name' }));
    expect(await getRedirect('first')).toBe('secret-name');
  });
});
