import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { subjectHash } from '@/lib/rate-limit';
import { clientIp, sameOrigin } from '@/lib/request-security';
import { contentSecurityPolicy, scriptHash, securityHeaders } from '@/lib/security-headers';
import { themeInitScript } from '@/lib/theme-script';

const directive = (csp: string, name: string) =>
  csp
    .split('; ')
    .find((d) => d === name || d.startsWith(`${name} `))
    ?.split(' ')
    .slice(1) ?? null;

describe('Content-Security-Policy', () => {
  const csp = contentSecurityPolicy();

  it('pins the one inline script by its hash', () => {
    const expected = `'sha256-${createHash('sha256').update(themeInitScript).digest('base64')}'`;
    expect(scriptHash(themeInitScript)).toBe(expected);
    expect(directive(csp, 'script-src')).toEqual(["'self'", expected]);
  });

  it('the document inlines exactly that script', () => {
    const doc = readFileSync(path.join(process.cwd(), 'src/pages/_document.tsx'), 'utf8');
    expect(doc).toContain('dangerouslySetInnerHTML={{ __html: themeInitScript }}');
    expect(doc).toContain("from '@/lib/theme'");
  });

  it('production is built with webpack, whose only inline script is the hashed one', () => {
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
    expect(pkg.scripts.build).toContain('--webpack');
    expect(pkg.scripts['build:vercel']).toContain('--webpack');
  });

  it('never allows inline or eval script', () => {
    const scripts = directive(csp, 'script-src') ?? [];
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(scripts.every((s) => s === "'self'" || s.startsWith("'sha256-"))).toBe(true);
  });

  it('blocks plugins, framing and base-tag tricks', () => {
    expect(directive(csp, 'object-src')).toEqual(["'none'"]);
    expect(directive(csp, 'frame-ancestors')).toEqual(["'none'"]);
    expect(directive(csp, 'base-uri')).toEqual(["'self'"]);
    expect(directive(csp, 'default-src')).toEqual(["'self'"]);
    expect(directive(csp, 'connect-src')).toEqual(["'self'"]);
    expect(directive(csp, 'frame-src')).toEqual(['https://www.youtube-nocookie.com']);
  });

  it('only submits forms to this site (and GitHub, for the sign-in redirect)', () => {
    expect(directive(csp, 'form-action')).toEqual(["'self'", 'https://github.com']);
  });
});

describe('security headers', () => {
  const names = (production: boolean) => securityHeaders(production).map((h) => h.key);

  it('sends the policy and HSTS only in production', () => {
    expect(names(true)).toContain('Content-Security-Policy');
    expect(names(true)).toContain('Strict-Transport-Security');
    expect(names(false)).not.toContain('Content-Security-Policy');
    expect(names(false)).not.toContain('Strict-Transport-Security');
  });

  it('always sends the basics', () => {
    for (const key of [
      'X-Content-Type-Options',
      'Referrer-Policy',
      'X-Frame-Options',
      'Permissions-Policy',
    ]) {
      expect(names(false)).toContain(key);
    }
  });

  it('does not commit subdomains to HTTPS', () => {
    const hsts = securityHeaders(true).find((h) => h.key === 'Strict-Transport-Security')!.value;
    expect(hsts).not.toMatch(/includeSubDomains|preload/i);
  });
});

describe('public pages', () => {
  it('never read the full settings, which hold the address booking requests are emailed to', () => {
    const pages = readdirSync('src/pages', { recursive: true, encoding: 'utf8' }).filter(
      (file) => file.endsWith('.tsx') && !file.startsWith('admin'),
    );
    expect(pages.length).toBeGreaterThan(8);
    // The blog and guide pages load their data in post-page.ts.
    for (const file of [...pages, '../lib/post-page.ts'])
      expect(readFileSync(`src/pages/${file}`, 'utf8'), file).not.toMatch(/\bgetSettings\b/);
  });
});

describe('same-origin check', () => {
  const req = (origin: string | undefined, host = 'example.com') => ({
    headers: { ...(origin ? { origin } : {}), host },
  });

  it('accepts this site and refuses everything else', () => {
    expect(sameOrigin(req('https://example.com'))).toBe(true);
    expect(sameOrigin(req('https://evil.example'))).toBe(false);
    expect(sameOrigin(req('https://example.com.evil.example'))).toBe(false);
    expect(sameOrigin(req('null'))).toBe(false);
    expect(sameOrigin(req(undefined))).toBe(false);
    expect(sameOrigin(req('not a url'))).toBe(false);
  });
});

describe('client address', () => {
  const socket = { remoteAddress: '10.0.0.9' } as never;

  it('prefers x-real-ip, then the first x-forwarded-for hop, then the socket', () => {
    expect(
      clientIp({ headers: { 'x-real-ip': '1.2.3.4', 'x-forwarded-for': '5.6.7.8' }, socket }),
    ).toBe('1.2.3.4');
    expect(clientIp({ headers: { 'x-forwarded-for': '5.6.7.8, 9.9.9.9' }, socket })).toBe(
      '5.6.7.8',
    );
    expect(clientIp({ headers: {}, socket })).toBe('10.0.0.9');
  });
});

describe('rate-limit subjects', () => {
  it('are stable, distinct and reveal nothing', () => {
    const a = subjectHash('victim@example.com');
    expect(a).toBe(subjectHash('victim@example.com'));
    expect(a).not.toBe(subjectHash('other@example.com'));
    expect(a).not.toContain('victim');
    expect(a).toMatch(/^[0-9a-f]{32}$/);
  });
});
