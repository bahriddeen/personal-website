import { Marquee } from '@/components/extra/Marquee';
import { FillImage } from '@/components/ui/FillImage';
import type { SitePhoto } from '@/lib/site';

/** Five of the widest tiles cover the strip, so with fewer photos the loop would show a gap. */
const MIN_TILES = 5;

/**
 * The owner's photos from Admin → Settings, as an endless strip.
 * Adapted from "image-auto-slider" (21st.dev, @waleedkibhen) on top of the site's Marquee.
 */
export function Photos({ photos }: { photos: SitePhoto[] }) {
  if (photos.length === 0) return null;
  const tiles = Array.from({ length: Math.ceil(MIN_TILES / photos.length) }, () => photos).flat();
  return (
    <section aria-labelledby="photos-heading" className="mt-16 w-full max-w-[1600px] sm:mt-20">
      <h2 id="photos-heading" className="sr-only">
        Photos
      </h2>
      {/* With reduced motion the strip stands still, so it scrolls by hand instead. */}
      <Marquee duration={tiles.length * 6} fadeAmount={10} className="motion-reduce:overflow-x-auto">
        {tiles.map((photo, i) => (
          <div
            key={i}
            // The vertical margin leaves room for the hover zoom and the shadow inside the strip.
            className="relative mx-3 my-6 h-48 w-48 overflow-hidden rounded-xl bg-zinc-200 shadow-lg transition duration-300 hover:scale-105 hover:brightness-110 dark:bg-zinc-800 md:h-64 md:w-64 lg:h-80 lg:w-80"
          >
            <FillImage
              src={photo.url}
              // Repeats that only fill the strip are not read out again.
              alt={i < photos.length ? photo.alt : ''}
              sizes="(min-width: 1024px) 320px, (min-width: 768px) 256px, 192px"
              // On screen from the start, and often the largest image there.
              priority={i < MIN_TILES}
              className="object-cover"
            />
          </div>
        ))}
      </Marquee>
    </section>
  );
}
