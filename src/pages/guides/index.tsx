import { MagnifyingGlass, SquaresFour } from '@phosphor-icons/react';
import type { GetStaticProps } from 'next';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { CATEGORY_LOOK, GuideCard } from '@/components/guides/GuideCard';
import { Layout, Section } from '@/components/layout/Layout';
import { SupportBlock } from '@/components/ui/Social';
import { cn } from '@/lib/cn';
import { getPublicSettings, listPublicPosts, type PostSummary } from '@/lib/db/queries';
import { matchesWords } from '@/lib/format';
import { CATEGORIES, CATEGORY_LABELS, GUIDES_PROMISE } from '@/lib/guides';
import type { SiteSettings } from '@/lib/site';

type Props = {
  site: SiteSettings;
  guides: PostSummary[];
};

export const getStaticProps: GetStaticProps<Props> = async () => {
  const [site, guides] = await Promise.all([getPublicSettings(), listPublicPosts('guides')]);
  return { props: { site, guides }, revalidate: 300 };
};

/** One full row: fewer cards are quicker to read than to search. */
const SEARCH_FROM = 3;

type Filter = { q: string; category: string };

export default function GuidesPage({ site, guides }: Props) {
  const { query, events } = useRouter();
  const [picked, setPicked] = useState<Filter | null>(null);
  // With so few guides that no buttons show, a filter from the address could not be undone.
  const address = guides.length < SEARCH_FROM ? {} : query;
  const { q, category } = picked ?? { q: String(address.q ?? ''), category: String(address.category ?? '') };
  const input = useRef<HTMLInputElement>(null);

  // "Free Guides" in the menu, clicked on this page, starts over.
  useEffect(() => {
    const reset = () => setPicked(null);
    events.on('routeChangeComplete', reset);
    return () => events.off('routeChangeComplete', reset);
  }, [events]);

  /** The filter lives in the address too, so Back from a guide returns to the same list. */
  function show(next: Filter) {
    setPicked(next);
    const qs = new URLSearchParams(Object.entries(next).filter(([, value]) => value.trim())).toString();
    const url = qs ? `/guides?${qs}` : '/guides';
    window.history.replaceState({ ...window.history.state, url, as: url }, '', url);
  }

  const used = CATEGORIES.filter((c) => guides.some((g) => g.guideCategory === c));
  const active = used.find((c) => c === category);
  const visible = guides.filter(
    (g) =>
      (!active || g.guideCategory === active) &&
      matchesWords(q, `${g.title} ${g.description} ${CATEGORY_LABELS[g.guideCategory!]} ${g.tags.join(' ')}`),
  );
  const total = `${guides.length} ${guides.length === 1 ? 'guide' : 'guides'}`;

  return (
    <Layout
      site={site}
      seo={{
        title: `Free Guides - ${site.title}`,
        description: GUIDES_PROMISE,
        path: '/guides',
        markdownPath: '/guides.md',
        // Search engines count an empty list as a broken page.
        noindex: guides.length === 0,
      }}
    >
      <Section className="my-10 lg:max-w-[960px]">
        <div className="mb-8 text-center">
          <h1 className="mb-3 text-3xl font-bold dark:text-zinc-100">Free Guides</h1>
          <p className="mx-auto max-w-xl text-balance leading-relaxed text-zinc-600 dark:text-zinc-400">
            {GUIDES_PROMISE}
          </p>
        </div>

        {guides.length >= SEARCH_FROM && (
          <>
            <form
              role="search"
              className="relative mb-5 w-full max-w-md"
              onSubmit={(e) => {
                e.preventDefault();
                input.current?.blur(); // the list is already filtered; this closes a phone's keyboard
              }}
            >
              <label htmlFor="guide-search" className="sr-only">
                Search guides
              </label>
              <MagnifyingGlass
                size={18}
                weight="bold"
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400"
              />
              <input
                ref={input}
                id="guide-search"
                name="q"
                type="search"
                autoComplete="off"
                spellCheck={false}
                maxLength={100}
                placeholder="Search guides"
                value={q}
                onChange={(e) => show({ q: e.target.value, category })}
                className="w-full rounded-2xl bg-white py-3 pl-11 pr-4 text-zinc-800 shadow-sm ring-1 ring-zinc-900/10 placeholder:text-zinc-500 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-white/10 dark:placeholder:text-zinc-400 [&::-webkit-search-cancel-button]:grayscale"
              />
            </form>
            {used.length > 1 && (
              <div className="mb-8 flex flex-wrap justify-center gap-2" role="group" aria-label="Filter by category">
                {([undefined, ...used] as const).map((c) => {
                  const Icon = c ? CATEGORY_LOOK[c].Icon : SquaresFour;
                  return (
                    <button
                      key={c ?? 'all'}
                      type="button"
                      aria-pressed={active === c}
                      onClick={() => show({ q, category: c ?? '' })}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition-all',
                        active === c
                          ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                          : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700',
                      )}
                    >
                      <Icon size={16} weight="bold" aria-hidden="true" />
                      {c ? CATEGORY_LABELS[c] : 'All'}
                    </button>
                  );
                })}
              </div>
            )}
            <p role="status" className="mb-4 w-full text-sm tabular-nums text-zinc-500 dark:text-zinc-400">
              {visible.length === guides.length ? total : `${visible.length} of ${total}`}
            </p>
          </>
        )}

        {guides.length === 0 ? (
          <p className="py-16 text-center text-zinc-500 dark:text-zinc-400">
            No guides yet. The first one is on its way.
          </p>
        ) : visible.length === 0 ? (
          <div className="py-16 text-center text-zinc-500 dark:text-zinc-400">
            <p>Nothing matches your search. Try another word.</p>
            <button
              type="button"
              onClick={() => {
                show({ q: '', category: '' });
                input.current?.focus();
              }}
              className="mt-4 rounded-full bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-600 transition-all hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
            >
              Show all guides
            </button>
          </div>
        ) : (
          <ul
            className={cn(
              'grid w-full gap-6',
              guides.length === 1 && 'max-w-sm',
              guides.length === 2 && 'max-w-[640px] sm:grid-cols-2',
              guides.length > 2 && 'sm:grid-cols-2 lg:grid-cols-3',
            )}
          >
            {visible.map((g) => (
              <li key={g.id}>
                <GuideCard guide={g} category={g.guideCategory!} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <SupportBlock links={site.links} />
    </Layout>
  );
}
