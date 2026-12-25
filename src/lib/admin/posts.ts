import type { z } from 'zod';
import { displayStatus, type Post, type PostInput } from '@/lib/db/queries';
import { postPath, sectionOf } from '@/lib/guides';
import type { postSchema } from './validation';

/** Publishing without a date means "now". Drafts keep whatever date was entered. */
export function toPostInput(data: z.infer<typeof postSchema>): PostInput {
  let publishedAt = data.publishedAt ? new Date(data.publishedAt) : null;
  if (data.status === 'published' && !publishedAt) publishedAt = new Date();
  return { ...data, publishedAt };
}

/**
 * Pages to regenerate after a post changed, given how it was before and is now. Only addresses
 * where it is or was public: building the page of a scheduled post would cache a 404, which its
 * first readers would still get after the publish time. The home page lists the newest posts.
 */
export function pagesToRefresh(
  ...versions: Array<Pick<Post, 'slug' | 'guideCategory' | 'status' | 'publishedAt'>>
): string[] {
  const live = versions.filter((p) => displayStatus(p) === 'published');
  return [...new Set(live.flatMap((p) => ['/', `/${sectionOf(p)}`, postPath(p)]))];
}
