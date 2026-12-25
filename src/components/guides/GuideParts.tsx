import Link from 'next/link';
import { CATEGORY_LOOK, CategoryTile } from '@/components/guides/GuideCard';
import type { GuideCategory, PostSummary } from '@/lib/db/queries';
import { CATEGORY_LABELS, postPath } from '@/lib/guides';

// The parts of a post page that only guides have. The guide pages hand them to PostView, so
// that blog posts do not download the category icons.

export function CategoryPill({ category }: { category: GuideCategory }) {
  const { Icon } = CATEGORY_LOOK[category];
  return (
    <Link
      href={`/guides?category=${category}`}
      className="flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
    >
      <Icon size={14} weight="bold" aria-hidden="true" />
      {CATEGORY_LABELS[category]}
    </Link>
  );
}

export function MoreGuides({ guides }: { guides: PostSummary[] }) {
  if (guides.length === 0) return null;
  return (
    <nav aria-labelledby="more-guides" className="mt-12 w-full">
      <h2 id="more-guides" className="mb-3 text-xl font-medium text-zinc-800 dark:text-zinc-200">
        More guides
      </h2>
      <ul className="-mx-3">
        {guides.map((guide) => (
          <li key={guide.id}>
            <Link
              href={postPath(guide)}
              className="flex items-center gap-3 rounded-2xl p-3 font-medium text-zinc-700 [overflow-wrap:anywhere] hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <CategoryTile category={guide.guideCategory!} />
              {guide.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
