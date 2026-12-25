import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db/client';
import { createPost, type PostInput } from '@/lib/db/queries';
import { sitemapXml } from '@/lib/feeds';
import postRoute from '@/pages/api/admin/posts/[id]';
import mdRoute from '@/pages/api/md/[[...path]]';
import searchRoute from '@/pages/api/search-index';
import { getStaticProps as blogList } from '@/pages/blogs';
import { freshDatabase } from './db';
import { callRoute } from './http';

vi.mock('next-auth/next', () => ({ getServerSession: async () => ({ admin: true }) }));

const up = await freshDatabase('guides_routes');
const PAST = new Date('2020-01-01T00:00:00Z');
const input: PostInput = {
  title: 'T',
  slug: 'first',
  description: 'd',
  contentMd: 'x',
  coverUrl: null,
  tags: [],
  guideCategory: null,
  status: 'published',
  publishedAt: PAST,
};

describe.skipIf(!up)('a blog post that becomes a guide', () => {
  beforeEach(() => getDb().execute(sql`truncate posts, redirects restart identity cascade`));

  const save = async (id: number, over: object) => {
    const refreshed: string[] = [];
    const body = { ...input, publishedAt: PAST.toISOString(), ...over };
    const res = await callRoute(postRoute, { method: 'PUT', query: { id: String(id) }, body, onRevalidate: (p) => refreshed.push(p) });
    expect(res.status).toBe(200);
    return { refreshed, post: (res.body as { post: { guideCategory: string | null } }).post };
  };
  const md = (...path: string[]) => callRoute(mdRoute, { method: 'GET', query: { path } as never });

  it('moves everywhere at once', async () => {
    const { id } = await createPost(input);
    const saved = await save(id, { guideCategory: 'setup' });
    expect(saved.post.guideCategory).toBe('setup');
    expect(saved.refreshed).toEqual(expect.arrayContaining(['/blogs', '/blogs/first', '/guides', '/guides/first']));
    const list = (await blogList({})) as unknown as { props: { posts: unknown[] } };
    expect(list.props.posts).toEqual([]);
    expect(JSON.stringify((await callRoute(searchRoute, { method: 'GET' })).body)).toContain('/guides/first');
  });

  it('sends the Markdown copy of an old address to the new one, once it is public', async () => {
    const { id } = await createPost(input);
    await save(id, { guideCategory: 'setup', slug: 'second' });
    expect((await md('guides', 'second')).status).toBe(200);
    for (const old of [['blogs', 'second'], ['blogs', 'first'], ['guides', 'first']])
      expect(await md(...old)).toMatchObject({ status: 307, headers: { location: '/guides/second.md' } });
    await save(id, { guideCategory: 'setup', slug: 'second', publishedAt: '2999-01-01T00:00:00.000Z' });
    for (const old of [['guides', 'second'], ['blogs', 'second'], ['blogs', 'first']]) expect((await md(...old)).status).toBe(404);
  });
});

it('keeps /guides out of the sitemap while there are none', () => {
  expect(sitemapXml([], '2026-01-01')).not.toContain('/guides');
});
