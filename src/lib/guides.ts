/** What makes a post a free guide: its category. No database import, so the browser can use it. */
import type { GuideCategory, PostSummary, Section } from '@/lib/db/queries';

/** In the order of the buttons on /guides. */
export const CATEGORY_LABELS: Record<GuideCategory, string> = {
  setup: 'Setup',
  ai: 'AI',
  coding: 'Coding',
  launch: 'Launch',
  career: 'Career',
};
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as GuideCategory[];

/** Under the title of /guides, and in search results. */
export const GUIDES_PROMISE =
  'Step-by-step guides to building and launching software, from my own projects. Free to read, no sign-up.';

export const sectionOf = (p: Pick<PostSummary, 'guideCategory'>): Section => (p.guideCategory ? 'guides' : 'blogs');

/** The address of a post or guide. Nothing else should build one. */
export const postPath = (p: Pick<PostSummary, 'guideCategory' | 'slug'>): string => `/${sectionOf(p)}/${p.slug}`;
