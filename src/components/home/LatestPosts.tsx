import Link from 'next/link';
import { PillLink } from '@/components/ui/PillLink';
import { formatDate, isoDay } from '@/lib/format';

/** What a row shows; the text of the post stays on the server. */
export type LatestPost = {
  path: string;
  title: string;
  description: string;
  publishedAt: string | null;
  minutes: number;
};

/** The newest blog posts. `count` is how many there are in all. */
export function LatestPosts({ posts, count }: { posts: LatestPost[]; count: number }) {
  if (posts.length === 0) return null;
  return (
    <section aria-labelledby="posts-heading" className="mt-24 w-full max-w-[960px] [overflow-wrap:anywhere] sm:mt-32">
      <h2
        id="posts-heading"
        className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-3xl"
      >
        Latest posts
      </h2>
      <ul className="mb-8 mt-8 border-t border-zinc-200 dark:border-zinc-700">
        {posts.map((post) => (
          <li key={post.path} className="border-b border-zinc-200 dark:border-zinc-700">
            <Link
              href={post.path}
              className="-mx-4 flex flex-col gap-x-10 gap-y-2 px-4 py-6 transition-colors hover:bg-zinc-100/60 dark:hover:bg-zinc-800/60 sm:flex-row sm:items-baseline sm:justify-between"
            >
              <div className="max-w-[600px]">
                <h3 className="text-pretty text-lg font-medium text-zinc-900 dark:text-zinc-100">{post.title}</h3>
                {post.description && (
                  <p className="mt-1 text-pretty leading-relaxed text-zinc-600 dark:text-zinc-400">{post.description}</p>
                )}
              </div>
              <p className="shrink-0 text-sm text-zinc-500 dark:text-zinc-400">
                {post.publishedAt && (
                  <>
                    <time dateTime={isoDay(post.publishedAt)}>{formatDate(post.publishedAt)}</time> ·{' '}
                  </>
                )}
                {post.minutes} min
              </p>
            </Link>
          </li>
        ))}
      </ul>
      <PillLink href="/blogs">{count > posts.length ? `All ${count} posts` : 'All posts'}</PillLink>
    </section>
  );
}
