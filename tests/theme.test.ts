import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { themeInitScript } from '@/lib/theme-script';

/** Runs the script in a browser whose system is set to dark, and says whether the page is dark. */
function opensDark(stored: string | null): boolean {
  let dark = false;
  runInNewContext(themeInitScript, {
    localStorage: { getItem: () => stored },
    window: { matchMedia: () => ({ matches: true }) },
    document: {
      documentElement: { classList: { toggle: (_name: string, on: boolean) => (dark = on) } },
    },
  });
  return dark;
}

describe('theme when a page opens', () => {
  it('is light unless the visitor picked dark', () => {
    expect(opensDark(null)).toBe(false);
    expect(opensDark('light')).toBe(false);
    expect(opensDark('dark')).toBe(true);
  });
});
