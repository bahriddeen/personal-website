import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { createPost, getRedirect, updatePost, type PostInput } from '@/lib/db/queries';
import { freshDatabase } from './db';

const up = await freshDatabase('posts');

const PAST = new Date('2020-01-01T00:00:00Z');
const FUTURE = new Date('2999-01-01T00:00:00Z');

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
