import { CaretRight } from '@phosphor-icons/react';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** Grey button that leads to a page with more, e.g. "All posts". */
export function PillLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex h-10 items-center gap-2 rounded-full bg-zinc-100 pl-5 pr-4 font-medium text-zinc-800 transition-colors hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
    >
      {children}
      <CaretRight size={14} weight="bold" aria-hidden="true" />
    </Link>
  );
}
