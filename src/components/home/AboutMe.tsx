import { FillImage } from '@/components/ui/FillImage';
import { PillLink } from '@/components/ui/PillLink';
import { SocialIcons } from '@/components/ui/Social';
import { cn } from '@/lib/cn';
import type { HomeContent } from '@/lib/home';
import type { SiteSettings } from '@/lib/site';

type Props = {
  home: HomeContent;
  site: SiteSettings;
  /** The About page has a text, so there is more to read. */
  hasAbout: boolean;
};

/** Who the owner is, next to a portrait. From Admin → Home. */
export function AboutMe({ home, site, hasAbout }: Props) {
  if (!home.heading) return null;
  return (
    <section
      aria-labelledby="about-heading"
      className={cn(
        'mt-24 grid w-full max-w-[960px] gap-12 [overflow-wrap:anywhere] sm:mt-32 lg:gap-20',
        home.photoUrl && 'md:grid-cols-[1.25fr_1fr]',
      )}
    >
      <div className="max-w-[640px]">
        <h2
          id="about-heading"
          className="whitespace-pre-line text-balance text-4xl font-semibold leading-[1.1] tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-5xl sm:leading-[1.1]"
        >
          {home.heading}
        </h2>
        {home.text && (
          <p className="mt-6 text-pretty text-lg leading-relaxed text-zinc-600 dark:text-zinc-400">{home.text}</p>
        )}
        {home.lead && (
          <p className="mt-10 whitespace-pre-line text-pretty text-xl font-medium leading-snug text-zinc-900 dark:text-zinc-100 sm:text-2xl sm:leading-snug">
            {home.lead}
          </p>
        )}
        {home.body && (
          <p className="mt-6 whitespace-pre-line text-pretty text-lg leading-relaxed text-zinc-600 dark:text-zinc-400">
            {home.body}
          </p>
        )}
        {home.facts.length > 0 && (
          <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4 md:max-lg:grid-cols-2">
            {home.facts.map((fact, i) => (
              <li key={i}>
                <p className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{fact.value}</p>
                <p className="mt-1 text-sm leading-snug text-zinc-600 dark:text-zinc-400">{fact.label}</p>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-3">
          {hasAbout && <PillLink href="/about">More about me</PillLink>}
          <SocialIcons links={site.links} />
        </div>
      </div>
      {home.photoUrl && (
        <div className="relative aspect-[4/5] self-start overflow-hidden rounded-3xl bg-zinc-200 dark:bg-zinc-800">
          <FillImage
            src={home.photoUrl}
            alt={site.title}
            sizes="(min-width: 1024px) 400px, (min-width: 768px) 40vw, 100vw"
            className="object-cover"
          />
        </div>
      )}
    </section>
  );
}
