import {
  Coffee,
  EnvelopeSimple,
  GithubLogo,
  Globe,
  InstagramLogo,
  LinkedinLogo,
  TelegramLogo,
  XLogo,
  YoutubeLogo,
  type Icon,
} from '@phosphor-icons/react';
import type { ComponentType } from 'react';
import {
  CoffeeColor,
  GithubColor,
  LinkedinColor,
  TelegramColor,
  YoutubeColor,
} from '@/components/ui/BrandIcons';
import { SubscribeForm } from '@/components/ui/SubscribeForm';
import { cn } from '@/lib/cn';
import type { SocialKind, SocialLink } from '@/lib/site';

export const SOCIAL_ICONS: Record<SocialKind, Icon> = {
  github: GithubLogo,
  linkedin: LinkedinLogo,
  telegram: TelegramLogo,
  instagram: InstagramLogo,
  x: XLogo,
  youtube: YoutubeLogo,
  coffee: Coffee,
  email: EnvelopeSimple,
  website: Globe,
};

/** Row of small round icons, used in the footer and next to the owner's portrait. */
export function SocialIcons({ links, className }: { links: SocialLink[]; className?: string }) {
  if (links.length === 0) return null;
  return (
    <ul className={cn('flex flex-wrap gap-2', className)}>
      {links.map((link, i) => {
        const IconComponent = SOCIAL_ICONS[link.kind];
        return (
          <li key={`${i}-${link.url}`}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={link.label}
              title={link.label}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 transition-all duration-200 hover:bg-zinc-200 active:scale-95 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
            >
              <IconComponent size={20} weight="fill" aria-hidden="true" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** Full-colour marks for the networks that have one; the rest fall back to Phosphor. */
const BRAND_ICONS: Partial<Record<SocialKind, ComponentType<{ className?: string }>>> = {
  telegram: TelegramColor,
  youtube: YoutubeColor,
  github: GithubColor,
  linkedin: LinkedinColor,
  coffee: CoffeeColor,
};

function TileIcon({ kind, size }: { kind: SocialKind; size: number }) {
  const Brand = BRAND_ICONS[kind];
  if (Brand) return <Brand className={size === 24 ? 'size-6' : 'size-7'} />;
  const IconComponent = SOCIAL_ICONS[kind] ?? Globe;
  return <IconComponent size={size} weight="fill" aria-hidden="true" />;
}

/** Tint, border and hover glow per network; the tooltip text takes the same colour. */
const TILE_STYLES: Record<SocialKind, string> = {
  telegram:
    'border-blue-200 bg-blue-50 text-[#1686B0] hover:bg-blue-100 hover:shadow-[0_0_15px_rgba(29,147,210,0.5)]',
  linkedin:
    'border-blue-200 bg-blue-50 text-[#1686B0] hover:bg-blue-100 hover:shadow-[0_0_15px_rgba(22,134,176,0.5)]',
  github:
    'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 hover:shadow-[0_0_15px_rgba(0,0,0,0.3)]',
  instagram:
    'border-pink-200 bg-pink-50 text-[#D62976] hover:bg-pink-100 hover:shadow-[0_0_15px_rgba(214,41,118,0.45)]',
  x: 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 hover:shadow-[0_0_15px_rgba(0,0,0,0.3)]',
  youtube:
    'border-red-200 bg-red-50 text-red-600 hover:bg-red-100 hover:shadow-[0_0_15px_rgba(255,0,0,0.5)]',
  coffee:
    'border-yellow-200 bg-yellow-50 text-yellow-700 hover:bg-yellow-100 hover:shadow-[0_0_15px_rgba(255,221,0,0.5)]',
  email:
    'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:shadow-[0_0_15px_rgba(16,185,129,0.45)]',
  website:
    'border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 hover:shadow-[0_0_15px_rgba(139,92,246,0.45)]',
};

function SocialTile({ link }: { link: SocialLink }) {
  return (
    <a
      href={link.url}
      aria-label={link.label}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'group relative flex h-16 w-16 items-center justify-center rounded-lg border p-3 transition-all duration-200 ease-out hover:-translate-y-1',
        TILE_STYLES[link.kind] ?? TILE_STYLES.website,
      )}
    >
      <span className="transition-transform duration-200 ease-out group-hover:scale-110">
        <TileIcon kind={link.kind} size={24} />
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-full z-10 mt-3 -translate-x-1/2 whitespace-nowrap rounded-md bg-white px-2 py-1 font-medium opacity-0 shadow-md transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {link.label}
      </span>
    </a>
  );
}

/** "Follow me on" block used on About and Talks. */
export function FollowBlock({ links, className }: { links: SocialLink[]; className?: string }) {
  if (links.length === 0) return null;
  return (
    <div className={cn('my-8 flex flex-col', className)}>
      <h2 className="mb-4 text-center text-xl font-medium text-zinc-800 dark:text-zinc-100">
        Follow me on
      </h2>
      <div className="flex flex-row flex-wrap justify-center gap-4">
        {links.map((link) => (
          <SocialTile key={link.url} link={link} />
        ))}
      </div>
    </div>
  );
}

const CARD_STYLES: Partial<Record<SocialKind, string>> = {
  coffee:
    'border-yellow-200 bg-yellow-50 hover:bg-yellow-100 hover:shadow-[0_0_15px_rgba(255,221,0,0.5)] text-yellow-700',
  telegram:
    'border-blue-200 bg-blue-50 hover:bg-blue-100 hover:shadow-[0_0_15px_rgba(29,147,210,0.5)] text-[#1686B0]',
  github:
    'border-gray-200 bg-gray-50 hover:bg-gray-100 hover:shadow-[0_0_15px_rgba(0,0,0,0.3)] text-gray-700',
  linkedin:
    'border-blue-200 bg-blue-50 hover:bg-blue-100 hover:shadow-[0_0_15px_rgba(22,134,176,0.5)] text-[#1686B0]',
};

const CARD_COPY: Partial<Record<SocialKind, string>> = {
  coffee: 'Buy me a coffee, if you found this helpful!',
  telegram: 'Shorter notes and updates, as they happen.',
  github: 'The code behind what I write about.',
  linkedin: 'Work history and the occasional post.',
};

/** Block under the blog index and each post: newsletter signup, then where to follow along. */
export function SupportBlock({ links, className }: { links: SocialLink[]; className?: string }) {
  // Up to two cards, preferring the channels where updates actually appear.
  const order: SocialKind[] = ['coffee', 'telegram', 'github', 'linkedin'];
  const cards = links
    .filter((l) => CARD_COPY[l.kind])
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
    .slice(0, 2);
  return (
    <div
      className={cn(
        'my-8 flex flex-col border-t border-gray-200 px-0 py-6 dark:border-zinc-700 sm:px-10',
        className,
      )}
    >
      <h2 className="mb-4 text-center text-xl font-medium text-gray-800 dark:text-gray-200">
        Want more like this?
      </h2>
      <p className="mb-5 text-center text-gray-600 dark:text-gray-300">
        Get new posts and guides by email. No spam, unsubscribe any time.
      </p>
      <SubscribeForm className="mx-auto mb-8 max-w-md" />
      <div className={cn('flex flex-col items-center justify-center gap-6 md:flex-row', cards.length === 0 && 'hidden')}>
        {cards.map((link) => {
          return (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                'group relative flex w-full max-w-sm flex-row items-center overflow-hidden rounded-lg border p-4 transition-all duration-300 ease-out hover:-translate-y-1 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 md:w-auto',
                CARD_STYLES[link.kind],
              )}
            >
              <span className="mr-4 flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border-2 border-white bg-white shadow-lg transition-all duration-300 ease-out group-hover:scale-110 dark:border-gray-600 dark:bg-gray-900">
                <TileIcon kind={link.kind} size={28} />
              </span>
              <span className="flex flex-col transition-transform duration-300 group-hover:translate-x-1">
                <span className="text-lg font-medium text-gray-800 dark:text-gray-200">
                  {link.label}
                </span>
                <span className="text-sm text-gray-600 dark:text-gray-300">
                  {CARD_COPY[link.kind]}
                </span>
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
}
