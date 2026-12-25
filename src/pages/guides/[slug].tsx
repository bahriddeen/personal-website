import type { GetStaticPaths, GetStaticProps } from 'next';
import 'katex/dist/katex.min.css';
import { PostPage } from '@/components/blog/PostPage';
import { CategoryPill, MoreGuides } from '@/components/guides/GuideParts';
import { listPublicPosts } from '@/lib/db/queries';
import { postPageProps, type PostPageProps } from '@/lib/post-page';

export const getStaticPaths: GetStaticPaths = async () => ({
  // Only this section: the build fails on a page that answers with a redirect.
  paths: (await listPublicPosts('guides')).map((p) => ({ params: { slug: p.slug } })),
  // New ones are rendered on first request, then cached like the rest.
  fallback: 'blocking',
});

export const getStaticProps: GetStaticProps<PostPageProps> = ({ params }) =>
  postPageProps('guides', String(params?.slug ?? ''));

export default function GuidePage(props: PostPageProps) {
  return (
    <PostPage
      {...props}
      pill={<CategoryPill category={props.post.guideCategory!} />}
      after={<MoreGuides guides={props.more} />}
    />
  );
}
