import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { pagesToRefresh } from '@/lib/admin/posts';
import { getDb } from '@/lib/db/client';
import {
  createPost,
  getPostById,
  getRedirect,
  isSlugTaken,
  listPostPage,
  listPublicPosts,
  updatePost,
  type PostInput,
} from '@/lib/db/queries';
import { freshDatabase } from './db';

const up = await freshDatabase('posts');

const PAST = new Date('2020-01-01T00:00:00Z');
const FUTURE = new Date('2999-01-01T00:00:00Z');

describe('pages to refresh after a post changed', () => {
  const live = { slug: 'live', guideCategory: null, status: 'published' as const, publishedAt: PAST.toISOString() };
  const scheduled = { ...live, slug: 'later', publishedAt: FUTURE.toISOString() };
  const draft = { ...live, slug: 'draft', status: 'draft' as const };

  it('never builds the page of a post that is not public, which would cache a 404', () => {
    expect(pagesToRefresh(scheduled)).toEqual([]);
    expect(pagesToRefresh(draft, scheduled)).toEqual([]);
  });

  it('covers a public post, its old address, and one that stopped being public', () => {
    expect(pagesToRefresh(live)).toEqual(['/', '/blogs', '/blogs/live']);
    expect(pagesToRefresh(live, { ...live, slug: 'renamed' })).toEqual(['/', '/blogs', '/blogs/live', '/blogs/renamed']);
    expect(pagesToRefresh(live, draft)).toEqual(['/', '/blogs', '/blogs/live']);
  });

  it('covers both sections when a post becomes a guide', () => {
    expect(pagesToRefresh(live, { ...live, guideCategory: 'setup' })).toEqual([
      '/',
      '/blogs',
      '/blogs/live',
      '/guides',
      '/guides/live',
    ]);
  });
});

const input = (over: Partial<PostInput> = {}): PostInput => ({
  title: 'T',
  slug: 'first',
  description: '',
  contentMd: 'x',
  coverUrl: null,
  tags: [],
  guideCategory: null,
  status: 'published',
  publishedAt: PAST,
  ...over,
});

describe.skipIf(!up)('posts in the database', () => {
  beforeEach(() => getDb().execute(sql`truncate posts, redirects restart identity cascade`));

  it('refuses a save from an editor opened before someone else saved', async () => {
    const opened = await createPost(input({ contentMd: 'Version 1' }));
    const newer = await updatePost(opened.id, input({ contentMd: 'Two hours of writing' }), opened.updatedAt);
    expect(newer).toMatchObject({ contentMd: 'Two hours of writing' });

    expect(await updatePost(opened.id, input({ contentMd: 'Version 1, typo fixed' }), opened.updatedAt)).toBe('stale');
    expect((await getPostById(opened.id))?.contentMd).toBe('Two hours of writing');
  });

  it('redirects an old address only while the post it moved to is public', async () => {
    const { id } = await createPost(input({ status: 'draft', publishedAt: null }));
    await updatePost(id, input({ slug: 'secret-name', status: 'draft', publishedAt: null }));
    expect(await getRedirect('first')).toBeNull();
    await updatePost(id, input({ slug: 'secret-name', publishedAt: FUTURE }));
    expect(await getRedirect('first')).toBeNull();
    await updatePost(id, input({ slug: 'secret-name' }));
    expect(await getRedirect('first')).toBe('/blogs/secret-name');
  });

  it('keeps guides and blog posts apart, and hides a scheduled guide', async () => {
    await createPost(input({ slug: 'note' }));
    await createPost(input({ slug: 'how-to', guideCategory: 'setup' }));
    await createPost(input({ slug: 'later', guideCategory: 'setup', publishedAt: FUTURE }));
    const slugs = async (section: 'blogs' | 'guides' | 'all') => (await listPublicPosts(section)).map((p) => p.slug).sort();
    expect(await slugs('blogs')).toEqual(['note']);
    expect(await slugs('guides')).toEqual(['how-to']);
    expect(await slugs('all')).toEqual(['how-to', 'note']);
    const admin = await listPostPage({ search: '', status: 'guide', page: 1 });
    expect(admin.rows.map((p) => p.slug).sort()).toEqual(['how-to', 'later']);
    expect(admin.counts).toMatchObject({ all: 3, guide: 2 });
  });

  it('keeps the old link of a renamed or moved guide working, and never shares an address with a post', async () => {
    const { id } = await createPost(input({ guideCategory: 'setup' }));
    expect(await isSlugTaken('first')).toBe(true);
    await updatePost(id, input({ slug: 'second', guideCategory: 'setup' }));
    expect(await getRedirect('first')).toBe('/guides/second');
    await updatePost(id, input({ slug: 'second', guideCategory: null }));
    expect(await getRedirect('first')).toBe('/blogs/second');
  });
});
