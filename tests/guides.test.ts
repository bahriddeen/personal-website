import { readFileSync, readdirSync } from 'node:fs';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import * as router from 'next/router';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { postSchema } from '@/lib/admin/validation';
import * as queries from '@/lib/db/queries';
import { llmsTxt, mdGuides, mdIndex, mdPost, mdSitemap, rssXml, sitemapXml } from '@/lib/feeds';
import { postEmail, preparePost } from '@/lib/newsletter';
import { postPageProps } from '@/lib/post-page';
import { defaultSettings } from '@/lib/site';
import GuidesPage from '@/pages/guides';
import nextConfig from '../next.config';

const DAY = '2026-01-01T00:00:00.000Z';
const post: queries.Post = {
  id: 1,
  slug: 'note',
  title: 'A note',
  description: 'd',
  contentMd: 'Text',
  coverUrl: null,
  tags: [],
  guideCategory: null,
  status: 'published',
  publishedAt: DAY,
  createdAt: DAY,
  updatedAt: DAY,
};
const guide: queries.Post = { ...post, id: 2, slug: 'how-to', title: 'How to', guideCategory: 'setup' };

describe('the address of a guide', () => {
  it('is never written by hand: postPath() knows the section', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
    expect(files.filter((f) => /\/(blogs|guides)\/\$?\{/.test(readFileSync(`src/${f}`, 'utf8')))).toEqual([]);
  });

  it('is right in RSS, both sitemaps, llms.txt, the Markdown copies and the newsletter', async () => {
    const outputs = [
      rssXml(defaultSettings, [post, guide], new Date(DAY)),
      sitemapXml([post, guide], '2026-01-01'),
      mdSitemap(defaultSettings, [post, guide], '2026-01-01'),
      llmsTxt(defaultSettings, [post, guide]),
      mdGuides([guide], '2026-01-01'),
      mdPost(guide),
      postEmail('Site', 'a@b.co', 't', await preparePost(guide)).html,
    ];
    for (const text of outputs) {
      expect(text).toContain('/guides/how-to');
      expect(text).not.toContain('/blogs/how-to');
    }
  });

  it('is not listed under a blog heading', () => {
    const under = (text: string, heading: string) => text.split(`## ${heading}`)[1].split('\n## ')[0];
    expect(under(llmsTxt(defaultSettings, [post, guide]), 'Blog Posts')).not.toContain('How to');
    expect(under(mdSitemap(defaultSettings, [post, guide], '2026-01-01'), 'Blog Posts')).not.toContain('How to');
    expect(under(mdIndex(defaultSettings, [post, guide], '2026-01-01'), 'Recent Posts')).not.toContain('How to');
  });

  it('has a Markdown twin, by .md and by Accept header', async () => {
    type Rewrite = { source: string; has?: unknown; destination: string };
    const { beforeFiles } = (await nextConfig.rewrites!()) as unknown as { beforeFiles: Rewrite[] };
    const target = (path: string, accept: boolean) => {
      for (const r of beforeFiles.filter((x) => Boolean(x.has) === accept)) {
        const params = getPathMatch(r.source, { strict: true, removeUnnamedParams: true, sensitive: false })(path);
        if (params) return r.destination.replace(/:(\w+)/g, (_, key: string) => String(params[key]));
      }
    };
    expect(target('/guides.md', false)).toBe('/api/md/guides');
    expect(target('/guides/how-to.md', false)).toBe('/api/md/guides/how-to');
    expect(target('/guides', true)).toBe('/api/md/guides');
    expect(target('/guides/how-to', true)).toBe('/api/md/guides/how-to');
    expect(target('/blogs/note.md', false)).toBe('/api/md/blogs/note');
  });
});

describe('a page opened at the wrong section or an old address', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(queries, 'getPublicSettings').mockResolvedValue(defaultSettings);
    vi.spyOn(queries, 'getPublicPost').mockImplementation(async (slug) => [post, guide].find((p) => p.slug === slug) ?? null);
    vi.spyOn(queries, 'getRedirect').mockImplementation(async (slug) => (slug === 'old' ? '/guides/how-to' : null));
    vi.spyOn(queries, 'listPublicPosts').mockResolvedValue([guide]);
  });

  it('redirects to where it is now, without loops', async () => {
    expect(await postPageProps('blogs', 'how-to')).toMatchObject({ redirect: { destination: '/guides/how-to' } });
    expect(await postPageProps('guides', 'note')).toMatchObject({ redirect: { destination: '/blogs/note' } });
    expect(await postPageProps('blogs', 'old')).toMatchObject({ redirect: { destination: '/guides/how-to' } });
    expect(await postPageProps('guides', 'how-to')).toMatchObject({ props: { post: { slug: 'how-to' } } });
    expect(await postPageProps('guides', 'nothing')).toMatchObject({ notFound: true });
    // Cached for longer, the old and the new address could point at each other after a move.
    expect(await postPageProps('guides', 'note')).toMatchObject({ revalidate: 60 });
  });
});

describe('a blog post', () => {
  it('does not download the icons of the guides: the guide pages pass their own parts in', () => {
    for (const file of ['PostView.tsx', 'PostPage.tsx'])
      expect(readFileSync(`src/components/blog/${file}`, 'utf8'), file).not.toContain('@/components/guides');
  });
});

describe('"More guides" under a guide', () => {
  const others = (['ai', 'setup', 'ai', 'setup'] as const).map((guideCategory, i) => ({ ...guide, id: 10 + i, slug: `g${i}`, guideCategory }));

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(queries, 'getPublicSettings').mockResolvedValue(defaultSettings);
    vi.spyOn(queries, 'getPublicPost').mockImplementation(async (slug) => (slug === 'note' ? post : guide));
  });
  const more = async (section: 'blogs' | 'guides', slug: string) => {
    const result = await postPageProps(section, slug);
    return 'props' in result && (await result.props).more.map((g) => g.slug);
  };

  it('offers up to three others: the same category first, then the newest', async () => {
    const list = vi.spyOn(queries, 'listPublicPosts').mockResolvedValue([others[0], guide, ...others.slice(1)]);
    expect(await more('guides', 'how-to')).toEqual(['g1', 'g3', 'g0']);
    expect(list).toHaveBeenCalledWith('guides');
  });

  it('is empty for the only guide, and for a blog post', async () => {
    vi.spyOn(queries, 'listPublicPosts').mockResolvedValue([guide]);
    expect(await more('guides', 'how-to')).toEqual([]);
    expect(await more('blogs', 'note')).toEqual([]);
  });
});

describe('saving a guide', () => {
  const base = { title: 'T', slug: 't', description: '', contentMd: '', coverUrl: null, tags: [], status: 'draft', publishedAt: null };

  it('treats a save without a category as a blog post, and refuses an unknown one', () => {
    expect(postSchema.parse(base).guideCategory).toBeNull();
    expect(postSchema.parse({ ...base, guideCategory: 'setup' }).guideCategory).toBe('setup');
    expect(postSchema.safeParse({ ...base, guideCategory: 'nope' }).success).toBe(false);
  });
});

describe('the Free Guides page', () => {
  const titles = (guides: queries.Post[], query: Record<string, string>) => {
    vi.spyOn(router, 'useRouter').mockReturnValue({ query, pathname: '/guides' } as unknown as router.NextRouter);
    const html = renderToStaticMarkup(createElement(GuidesPage, { site: defaultSettings, guides }));
    return guides.filter((g) => html.includes(`>${g.title}<`)).map((g) => g.title);
  };
  const setup = { ...guide, id: 1, title: 'First' };
  const ai = { ...guide, id: 2, title: 'Second', guideCategory: 'ai' as const };
  const coding = { ...guide, id: 3, title: 'Third', guideCategory: 'coding' as const };

  it('opens on the category and search in its address', () => {
    expect(titles([setup, ai, coding], { category: 'ai' })).toEqual(['Second']);
    expect(titles([setup, ai, coding], { q: 'thi' })).toEqual(['Third']);
    expect(titles([setup, { ...ai, tags: ['Postgres'] }, coding], { q: 'postgres' })).toEqual(['Second']);
  });

  it('shows every guide while there are too few for the buttons that undo a filter', () => {
    expect(titles([setup, ai], { category: 'ai' })).toEqual(['First', 'Second']);
    expect(titles([setup, ai], { q: 'nothing' })).toEqual(['First', 'Second']);
  });
});
