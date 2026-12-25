import type { GetStaticProps } from 'next';
import { AboutMe } from '@/components/home/AboutMe';
import { Intro, Projects } from '@/components/home/Intro';
import { LatestPosts, type LatestPost } from '@/components/home/LatestPosts';
import { Photos } from '@/components/home/Photos';
import { Work } from '@/components/home/Work';
import { Layout } from '@/components/layout/Layout';
import {
  getHome,
  getPage,
  getPublicSettings,
  listPublicPostsWithContent,
  listPublishedProjects,
  type Project,
} from '@/lib/db/queries';
import { isoDay, readingTime } from '@/lib/format';
import { postPath } from '@/lib/guides';
import type { HomeContent } from '@/lib/home';
import { SITE_URL, absoluteUrl, type SiteSettings } from '@/lib/site';

type Props = {
  site: SiteSettings;
  projects: Project[];
  home: HomeContent;
  hasAbout: boolean;
  /** YYYY-MM, from the server: how long the current jobs have lasted must not differ in the browser. */
  month: string;
  posts: LatestPost[];
  postCount: number;
};

const LATEST_POSTS = 4;

export const getStaticProps: GetStaticProps<Props> = async () => {
  const [site, projects, home, about, posts] = await Promise.all([
    getPublicSettings(),
    listPublishedProjects(),
    getHome(),
    getPage('about'),
    listPublicPostsWithContent('blogs'),
  ]);
  return {
    props: {
      site,
      projects,
      home,
      hasAbout: about.contentMd.trim() !== '',
      month: isoDay(new Date()).slice(0, 7),
      posts: posts.slice(0, LATEST_POSTS).map((post) => ({
        path: postPath(post),
        title: post.title,
        description: post.description,
        publishedAt: post.publishedAt,
        minutes: readingTime(post.contentMd),
      })),
      postCount: posts.length,
    },
    revalidate: 300,
  };
};

export default function HomePage({ site, projects, home, hasAbout, month, posts, postCount }: Props) {
  return (
    <Layout
      site={site}
      seo={{
        title: site.title,
        path: '/',
        markdownPath: '/index.md',
        jsonLd: {
          '@type': 'WebSite',
          name: site.title,
          description: site.description,
          url: SITE_URL,
          author: {
            '@type': 'Person',
            name: site.author,
            url: absoluteUrl('/about'),
            ...(site.avatarUrl ? { image: absoluteUrl(site.avatarUrl) } : {}),
          },
          sameAs: site.links.filter((l) => l.kind !== 'email').map((l) => l.url),
        },
      }}
    >
      <Intro site={site} />
      <Projects projects={projects} />
      <Photos photos={site.photos} />
      <AboutMe home={home} site={site} hasAbout={hasAbout} />
      <Work jobs={home.jobs} month={month} />
      <LatestPosts posts={posts} count={postCount} />
    </Layout>
  );
}
