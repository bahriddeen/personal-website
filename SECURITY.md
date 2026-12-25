# Security

How this site is protected, and what only you can do. Code protections are enforced and tested;
the account checklist is where real-world breaches (including at very large companies) usually start.

## What the code enforces

| Area                          | Protection                                                                                                                                                                                                                                                                                                | Where                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Admin access                  | One GitHub account, matched by **numeric id** (usernames can be re-registered). Re-checked on every request, so changing `ADMIN_GITHUB_ID` locks a stolen session out at once. A session ends 7 days after signing in, however much it is used. No dev login in production builds.                                                                   | `src/lib/auth.ts`                                    |
| Admin API and pages           | Every `/api/admin/*` route goes through `withAdmin` (session + same-origin check on writes); every admin page through `adminPage`. Authorisation is done in the handlers, never in middleware alone (Next.js middleware bypasses were CVE-2026-44573/44574/44575).                                        | `src/lib/admin/server.ts`                            |
| Script injection (XSS)        | Content-Security-Policy with **no `unsafe-inline` / `unsafe-eval` for scripts**: only this site's bundles and the one theme script, pinned by SHA-256. Markdown drops raw HTML and unsafe URL schemes; JSON-LD escapes `<`; emails escape every field.                                                    | `src/lib/security-headers.ts`, `src/lib/markdown.ts` |
| Clickjacking, sniffing, leaks | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (camera, mic, location, payment, USB… off), COOP `same-origin`, HSTS (2 years).                                                                                                                     | same                                                 |
| Abuse of public forms         | Same-origin check, honeypot, body-size caps, and **database-backed rate limits**: signup 5 / 10 min per IP, 3 / day per address, 200 / hour overall; booking 5 / hour per IP, 100 / day overall; token links 30 / 10 min per IP. Forms that fail validation change nothing and are not counted. Signup answers every visitor the same way, so the list cannot be probed. | `src/lib/rate-limit.ts`                              |
| Uploads                       | Type decided from the file's bytes, not the header; SVG refused; 4 MB cap; random file names.                                                                                                                                                                                                             | `src/lib/admin/images.ts`                            |
| Data access                   | Parameterised queries only (Drizzle); `LIKE` wildcards escaped; CSV export neutralises spreadsheet formulas.                                                                                                                                                                                              | `src/lib/db`, `src/lib/newsletter.ts`                |
| Newsletter tokens             | 192-bit random; unsubscribe is POST-only so email link scanners cannot unsubscribe people.                                                                                                                                                                                                                | `src/lib/newsletter.ts`                              |
| Dependencies                  | `npm audit --omit=dev` is clean (build-only tools such as `drizzle-kit` still report moderate issues that do not reach the site). `.npmrc` blocks install scripts (the npm worm vector) and refuses versions younger than 3 days.                                                                                                                                                                          | `.npmrc`, `package.json` `overrides`                 |
| Dev database                  | Bound to `127.0.0.1` only.                                                                                                                                                                                                                                                                                | `docker-compose.yml`                                 |

**Production must be built with `next build --webpack`** (already set in `npm run build` and
`build:vercel`). The Turbopack build inlines a script that changes on every build, which the
strict CSP would block. `tests/security.test.ts` fails if this is removed.

## Your checklist (cannot be done from code)

Do these first; they matter more than anything above.

1. **GitHub** (the only way into `/admin`): turn on a passkey or hardware key, remove SMS as a
   2FA fallback, and review _Settings → Applications_ and _SSH and GPG keys_ for anything you
   do not recognise.
2. **Vercel and Neon, Resend, your domain registrar**: 2FA on each; a passkey where offered.
   The registrar and DNS account can take over the whole site and every email address on it.
3. **Vercel environment variables**: mark `NEXTAUTH_SECRET`, `GITHUB_SECRET`, `DATABASE_URL`,
   `BLOB_READ_WRITE_TOKEN`, `RESEND_API_KEY` as **Sensitive**, and keep them out of Preview
   deployments you do not need. Rotate all of them if a laptop, token or CI log may have leaked.
4. **Email authentication**: SPF, DKIM (Resend gives you both) and a DMARC record at least
   `p=quarantine`, so nobody can send convincing mail as your domain.
5. **GitHub repo** (once it has a remote): branch protection on `main`, Dependabot security
   updates, secret scanning with push protection.
6. **Backups**: Neon point-in-time restore on; export subscribers now and then (Admin → Newsletter).
7. **AI coding tools**: they read your repo and run commands. Keep `.env*` out of what they can
   read where you can, review any project instruction files (`CLAUDE.md`, `.cursor/`, MCP
   configs) added by a dependency or a pull request, and never paste secrets into a chat.

## Routine

- Monthly: `npm audit` and `npm outdated`; update, run `npm test`, `npm run typecheck`, `npm run build`.
- Urgent fix to a brand-new release: `npm install pkg@x.y.z --min-release-age=0`, once, then review the diff.
- If you ever see the admin signed in when you did not sign in: change `NEXTAUTH_SECRET`
  (signs everyone out) and review GitHub's security log.

## Known limits

- `style-src` allows inline styles (React, styled-jsx and KaTeX need them). That cannot run code.
- Rate limiting trusts `x-real-ip` / `x-forwarded-for`, which Vercel sets itself. On another host
  without such a proxy, a determined attacker could spoof them; per-address and overall caps still hold.
- Confirmation links change state on GET, so a mail scanner that opens them can confirm a signup
  the person requested anyway; it cannot create one.
- No audit log of admin actions yet.
