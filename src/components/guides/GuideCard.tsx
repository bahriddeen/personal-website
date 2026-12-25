import { ArrowRight, Briefcase, Code, RocketLaunch, Sparkle, Wrench, type Icon } from '@phosphor-icons/react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import type { GuideCategory, PostSummary } from '@/lib/db/queries';
import { CATEGORY_LABELS, postPath } from '@/lib/guides';

/** Colour shows in two quiet places only: the icon tile, and the ring of a card under the mouse. */
export const CATEGORY_LOOK: Record<GuideCategory, { Icon: Icon; tile: string; ring: string }> = {
  setup: {
    Icon: Wrench,
    tile: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    ring: 'hover:ring-amber-600 dark:hover:ring-amber-400',
  },
  ai: {
    Icon: Sparkle,
    tile: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
    ring: 'hover:ring-purple-600 dark:hover:ring-purple-400',
  },
  coding: {
    Icon: Code,
    tile: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    ring: 'hover:ring-blue-600 dark:hover:ring-blue-400',
  },
  launch: {
    Icon: RocketLaunch,
    tile: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    ring: 'hover:ring-red-600 dark:hover:ring-red-400',
  },
  career: {
    Icon: Briefcase,
    tile: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    ring: 'hover:ring-emerald-600 dark:hover:ring-emerald-400',
  },
};

export function CategoryTile({ category }: { category: GuideCategory }) {
  const { Icon, tile } = CATEGORY_LOOK[category];
  return (
    <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', tile)}>
      <Icon size={16} weight="bold" aria-hidden="true" />
    </span>
  );
}

/** The title link covers the whole card, so a screen reader hears one short link. */
export function GuideCard({ guide, category }: { guide: PostSummary; category: GuideCategory }) {
  return (
    <article
      className={cn(
        'group relative flex h-full flex-col rounded-3xl bg-white p-6 shadow-sm ring-1 ring-zinc-900/10 transition duration-200 ease-out hover:shadow-lg hover:shadow-zinc-900/5 motion-safe:hover:-translate-y-1 dark:bg-zinc-800/50 dark:ring-white/10',
        CATEGORY_LOOK[category].ring,
      )}
    >
      <p className="mb-4 flex items-center gap-2.5 text-sm font-medium text-zinc-600 dark:text-zinc-400">
        <CategoryTile category={category} />
        {CATEGORY_LABELS[category]}
      </p>
      <h2 className="line-clamp-3 text-balance text-lg font-semibold leading-snug text-zinc-900 [overflow-wrap:anywhere] dark:text-zinc-100">
        <Link
          href={postPath(guide)}
          className="after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-link dark:focus-visible:after:outline-link-dark"
        >
          {guide.title}
        </Link>
      </h2>
      <p className="mt-2 line-clamp-5 text-pretty text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">
        {guide.description}
      </p>
      <p
        aria-hidden="true"
        className="mt-auto flex items-center gap-1.5 pt-5 text-sm font-medium text-zinc-900 dark:text-zinc-100"
      >
        Read guide
        <ArrowRight size={14} weight="bold" className="transition-transform motion-safe:group-hover:translate-x-0.5" />
      </p>
    </article>
  );
}
