import type { GetStaticPropsResult } from 'next';
import {
  getPublicPost,
  getPublicSettings,
  getRedirect,
  listPublicPosts,
  type Post,
  type PostSummary,
  type Section,
} from '@/lib/db/queries';
import { postPath } from '@/lib/guides';
import { renderMarkdown } from '@/lib/markdown';
import type { SiteSettings } from '@/lib/site';

export type PostPageProps = { site: SiteSettings; post: Post; html: string; more: PostSummary[] };

/** Static props of /blogs/<slug> and /guides/<slug>. A renamed or moved post redirects to where it is now. */
export async function postPageProps(section: Section, slug: string): Promise<GetStaticPropsResult<PostPageProps>> {
  const post = await getPublicPost(slug);
  const path = post ? postPath(post) : await getRedirect(slug);
  // Both kept short: a scheduled post appears soon after its publish time, and a post that moved
  // back is not redirected by the old answer.
  if (!path) return { notFound: true, revalidate: 60 };
  if (!post || path !== `/${section}/${slug}`) {
    return { redirect: { destination: path, permanent: false }, revalidate: 60 };
  }
  const [site, html, more] = await Promise.all([getPublicSettings(), renderMarkdown(post.contentMd), moreGuides(post)]);
  return { props: { site, post, html, more }, revalidate: 300 };
}

/** Where to go after a guide: up to three others, the same category first, then the newest. */
async function moreGuides(post: Post): Promise<PostSummary[]> {
  if (!post.guideCategory) return [];
  const others = (await listPublicPosts('guides')).filter((g) => g.id !== post.id);
  const near = (g: PostSummary) => (g.guideCategory === post.guideCategory ? 0 : 1);
  return others.sort((a, b) => near(a) - near(b)).slice(0, 3);
}
