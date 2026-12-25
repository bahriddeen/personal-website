import type { ReactNode } from 'react';
import { PostView } from '@/components/blog/PostView';
import { Layout } from '@/components/layout/Layout';
import { changedAt, isoDay } from '@/lib/format';
import { CATEGORY_LABELS, postPath } from '@/lib/guides';
import type { PostPageProps } from '@/lib/post-page';
import { absoluteUrl } from '@/lib/site';

/** The page of a blog post or a guide. */
export function PostPage({ site, post, html, pill, after }: PostPageProps & { pill?: ReactNode; after?: ReactNode }) {
  const url = postPath(post);
  const topic = post.guideCategory ? CATEGORY_LABELS[post.guideCategory] : post.tags[0];
  const image = post.coverUrl || `/api/og?title=${encodeURIComponent(post.title)}`;
  const published = post.publishedAt ? isoDay(post.publishedAt) : undefined;

  return (
    <Layout
      site={site}
      seo={{
        title: `${post.title} - ${site.title}`,
        description: post.description,
        path: url,
        image,
        type: 'article',
        publishedTime: published,
        modifiedTime: isoDay(changedAt(post)),
        tags: post.tags,
        markdownPath: `${url}.md`,
        jsonLd: {
          '@type': post.guideCategory ? 'Article' : 'BlogPosting',
          headline: post.title,
          description: post.description,
          image: absoluteUrl(image),
          datePublished: published,
          dateModified: isoDay(changedAt(post)),
          author: { '@type': 'Person', name: site.author, url: absoluteUrl('/about') },
          publisher: { '@type': 'Person', name: site.author },
          mainEntityOfPage: { '@type': 'WebPage', '@id': absoluteUrl(url) },
          keywords: post.tags.join(', '),
          ...(topic ? { articleSection: topic } : {}),
        },
      }}
    >
      <PostView post={post} html={html} site={site} pill={pill} after={after} />
    </Layout>
  );
}
