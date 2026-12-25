/**
 * Browser security headers, applied to every page and API response from next.config.ts.
 * Imported with a relative path and no other dependencies, because the Next config loads
 * before the "@/" alias exists.
 */
import { createHash } from 'node:crypto';
import { themeInitScript } from './theme-script';

/** CSP source for an inline script: its SHA-256, so only this exact text may run. */
export function scriptHash(source: string): string {
  return `'sha256-${createHash('sha256').update(source).digest('base64')}'`;
}

/**
 * Content-Security-Policy for production.
 *
 * - Scripts: this origin's bundles plus the one inline theme bootstrap, pinned by hash. No
 *   `unsafe-inline`, no `unsafe-eval`, so an injected <script> or inline handler never runs.
 *   (`__NEXT_DATA__` and the JSON-LD blocks are data, not scripts, and are not governed by it.)
 *   Production must be built with webpack (`next build --webpack`, see package.json): the
 *   Turbopack build inlines a chunk-loader script whose text changes every build, which no
 *   fixed hash can cover, so the page would not hydrate under this policy.
 * - Styles keep `unsafe-inline`: React `style` props, styled-jsx and KaTeX all emit inline
 *   styles. Style injection cannot run code, so this is the accepted trade.
 * - Images may come from any https host, since post covers are pasted as URLs by the owner.
 * - The only embed is the privacy-enhanced YouTube player on /talks.
 * - `form-action` includes github.com because Chrome also applies it to the redirect that
 *   follows a sign-in form post.
 */
export function contentSecurityPolicy(): string {
  const directives: Array<[string, string[]]> = [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'", scriptHash(themeInitScript)]],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:', 'https:']],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', ["'self'"]],
    ['media-src', ["'self'", 'https:']],
    ['frame-src', ['https://www.youtube-nocookie.com']],
    ['worker-src', ["'self'", 'blob:']],
    ['manifest-src', ["'self'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'", 'https://github.com']],
    ['frame-ancestors', ["'none'"]],
    ['upgrade-insecure-requests', []],
  ];
  return directives.map(([name, values]) => [name, ...values].join(' ')).join('; ');
}

type Header = { key: string; value: string };

/**
 * Headers for every response. The CSP is production-only: the dev server needs eval and
 * inline scripts for hot reload, and a policy loosened for that would prove nothing.
 */
export function securityHeaders(production: boolean): Header[] {
  const headers: Header[] = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Frame-Options', value: 'DENY' },
    // Keeps other sites from holding a window reference into this one (Spectre-class leaks).
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    {
      key: 'Permissions-Policy',
      value: [
        'camera=()',
        'microphone=()',
        'geolocation=()',
        'payment=()',
        'usb=()',
        'serial=()',
        'bluetooth=()',
        'hid=()',
        'browsing-topics=()',
      ].join(', '),
    },
  ];
  if (production) {
    headers.push(
      { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
      // Two years. No includeSubDomains/preload: those commit every subdomain of the domain.
      { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
    );
  }
  return headers;
}
