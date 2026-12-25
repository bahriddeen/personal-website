# LAUNCH — how the live site is set up

The site went live at **https://bahriddin.com** on 2026-12-25. This file records every service
it uses, how each one is connected, and what to do when something needs changing. No keys or
passwords are written here: they live only in the services themselves.

## At a glance

| Piece | Service | Where to change it |
|---|---|---|
| Domain | Registered at **Spaceship** | Spaceship account (renewal, ownership) |
| DNS | **Cloudflare** (nameservers point there) | Cloudflare → bahriddin.com → DNS → Records |
| Hosting | **Vercel**, team *Neco*, project `personal-website` | vercel.com → personal-website |
| Database | **Neon** Postgres, added through Vercel Storage | Vercel → Storage, or the Neon console |
| Images | **Vercel Blob** | Vercel → Storage |
| Backups | Private GitHub repo `bahriddeen/bahriddin-backups`, nightly | That repo → Actions |
| Admin login | **GitHub OAuth app**, one allowed account | github.com/settings/developers |
| Sending email | **Resend**, region North Virginia (us-east-1) | resend.com → Domains / API Keys |
| Receiving email | **Cloudflare Email Routing** | Cloudflare → Email Service → Email Routing |
| Code | GitHub `bahriddeen/personal-website`, branch `main` | Every push to `main` deploys to production |

## Hosting (Vercel)

- Project `personal-website` in the *Neco* team. Every push to `main` builds and deploys;
  `npm run build:vercel` applies database migrations first, then builds.
- Server code runs in Vercel's Washington DC region (`iad1`). To move it later, see
  [MOVING.md](MOVING.md).
- **Domains:** `bahriddin.com` serves the site; `www.bahriddin.com` redirects to it permanently
  (308). The old address `bahriddin-m.vercel.app` still works too.
- **Environment variables** (Settings → Environment Variables, Production):

  | Variable | What it is |
  |---|---|
  | `NEXT_PUBLIC_SITE_URL`, `NEXTAUTH_URL` | `https://bahriddin.com` |
  | `NEXTAUTH_SECRET` | Signs admin sessions. Changing it signs everyone out |
  | `GITHUB_ID`, `GITHUB_SECRET` | The GitHub OAuth app |
  | `ADMIN_GITHUB_ID` | `124910953`, the only GitHub account allowed into `/admin` |
  | `DATABASE_URL` (+ other `DATABASE_*`) | Neon, set by the Vercel integration |
  | `BLOB_READ_WRITE_TOKEN` (+ `BLOB_*`) | Image uploads, set by the Vercel integration |
  | `RESEND_API_KEY` | The site's Resend key (sending only, bahriddin.com only) |
  | `NEWSLETTER_FROM` | `Bahriddin <hello@bahriddin.com>` |

- **A new value only takes effect after a new deploy.** Push a commit, or in Vercel open the
  latest deployment → ⋯ → Redeploy.
- **Known leftover:** a second Vercel project, `bahriddeens-projects/personal-website`, belongs to
  a different Vercel account and also tries to build every push. It fails, which shows a red ❌
  on GitHub commits. It cannot affect the live site. To remove it, sign in to Vercel the way that
  account was created (try Google or another email; GitHub sign-in opens the main account) and
  delete it from its Settings, or ask Vercel support.

## Admin login (GitHub OAuth)

- OAuth app at github.com/settings/developers.
  - Homepage URL: `https://bahriddin.com`
  - Callback URL: `https://bahriddin.com/api/auth/callback/github`
- Sign in at **https://bahriddin.com/admin**. Tested and working on launch day.
- If the domain ever changes, update both URLs in the OAuth app **and** `NEXT_PUBLIC_SITE_URL` /
  `NEXTAUTH_URL` in Vercel, then redeploy.

## DNS records (Cloudflare)

All records are **DNS only** (grey cloud). Turning the orange proxy on for the Vercel records
breaks HTTPS certificates; turning it on for the email records breaks email.

| Name | Type | Points to | For |
|---|---|---|---|
| `bahriddin.com` | CNAME | Vercel (`…vercel-dns-017.com`) | The site |
| `www` | CNAME | Vercel (same) | Redirect to the site |
| `_vercel` | TXT ×2 | `vc-domain-verify=…` | Proves the domain to Vercel |
| `send` | CNAME | `send.forge.rmta.net` | Resend: SPF and bounces |
| `rsend` | CNAME | `rsend.forge.rmta.net` | Resend: SPF and bounces |
| `resend._domainkey` | TXT | `p=MIGf…` | Resend: DKIM signature |
| `_dmarc` | TXT | `v=DMARC1; p=quarantine; adkim=r; aspf=r;` | Tells inboxes to junk mail faking bahriddin.com |
| `bahriddin.com` | MX ×3 | `route1/2/3.mx.cloudflare.net` | Email Routing: receives mail (added and locked by Cloudflare) |

Do not delete records you do not recognise without checking this table first.

## Email

```
Site (newsletter, confirmations, booking alerts, declined calls) ──► Resend ──► inboxes
Gmail "Send mail as hello@" ──► Resend SMTP ──► recipients
Anyone ──► hello@bahriddin.com ──► Cloudflare Email Routing ──► personal Gmail
```

### Sending: Resend

- Domain `bahriddin.com` verified (DKIM, SPF, DMARC). Click and open tracking are **off**: they
  hurt deliverability and privacy.
- Two API keys, both *Sending access* limited to bahriddin.com:
  - the site's key, stored in Vercel as `RESEND_API_KEY`;
  - **Gmail SMTP**, used only by Gmail.
  Revoking one does not break the other.
- **Free plan: 100 emails a day, 3,000 a month**, shared by everything above. Past about 100
  subscribers one newsletter will not fit in a day: the send stops at the limit and *Continue* in
  the admin mails the rest the next day (the limit resets at midnight UTC). While the limit is used
  up, signup confirmations, booking alerts and Gmail's hello@ cannot send either, so move to
  Resend Pro ($20/month, no daily limit) before that point.
- Tested on launch day: signing up at `/newsletter` delivered the confirmation email.
- Booking alerts come from `booking@bahriddin.com` (no mailbox needed). Gmail ignores the reply
  address on mail from your own *Send mail as* addresses, so from hello@, *Reply* would write to you.

### Receiving: Cloudflare Email Routing

- Rule: `hello@bahriddin.com` → personal Gmail (destination verified). Active.
- Catch-all: **off** (mail to any other address is dropped), which keeps spam out.
- Cloudflare → Email Routing → **Activity log** shows each incoming message and whether it was
  forwarded or dropped.

### Replying as hello@: Gmail "Send mail as"

- Gmail → Settings → Accounts and Import → *Send mail as* → `hello@bahriddin.com`
  - SMTP server `smtp.resend.com`, port `587`, TLS, username `resend`, password = the
    **Gmail SMTP** Resend key.
- *When replying:* reply from the same address the message was sent to.
- If Gmail ever reports it cannot send as hello@, the Gmail SMTP key was probably revoked:
  create a new one in Resend and update the password in that Gmail setting.

## Backups

Every night at 03:00 Tashkent time a GitHub Action in the **private** repo
`bahriddeen/bahriddin-backups` copies every database table (JSON), every post (Markdown) and
every uploaded image into that repo. A commit is made only when something changed, so each
commit is one point in time you can go back to, for as long as the repo exists.

- Code: `scripts/backup.mjs` and `scripts/restore.mjs` here (no data or passwords in this
  public repo). Restore steps are in the backup repo's README.
- Secrets in the backup repo (Settings → Secrets and variables → Actions): `DATABASE_URL`
  (from the Neon console) and `BLOB_READ_WRITE_TOKEN` (Vercel → Storage → the Blob store).
  They are copies: if you rotate either one, update it there too, or the nightly run fails.
- Back up now: backup repo → Actions → Nightly backup → Run workflow. GitHub emails you when a
  run fails.
- Tested on launch day: backup → restore into an empty database → backup again gave identical
  files, with every table filled.
- Neon's own undo window (6 hours on the free plan) is still the quickest fix for a mistake
  noticed right away.

## GitHub repository

- **Dependabot security updates:** on. It opens pull requests when a dependency has a known
  vulnerability. Merging one deploys it.
- **Secret scanning and push protection:** on. A push containing a recognised key is refused.
- **Branch protection on `main`:** force-pushes and branch deletion are blocked. Normal pushes
  still work; no pull request is required.

## Checks on launch day

- Unit tests 169/169, type check and lint clean, production build passes.
- `npm audit --omit=dev`: 0 vulnerabilities (build-only tools still report 6 moderate issues
  that do not reach the site; see SECURITY.md).
- Lighthouse 13.9.1 on the live site (performance / accessibility / best practices / SEO):

  | Page | Phone | Desktop |
  |---|---|---|
  | Home | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
  | Blog post | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |

## Still to do

1. **Content:** replace the placeholder posts, talks and projects, the About page and photo, and
   the "PLACEHOLDER" word in the home page strip (Admin → Settings). Replace
   `public/og-default.png` and `public/favicon.svg` with your own.
2. **Delete the second Vercel project** (see Hosting).
3. **Accounts** (from SECURITY.md): 2FA or a passkey on GitHub, Vercel, Neon, Resend, Cloudflare
   and Spaceship; mark secret variables *Sensitive* in Vercel; turn on Neon point-in-time restore.

## When something breaks

| Symptom | First thing to check |
|---|---|
| Site down or old version showing | Vercel → Deployments: did the last build fail? Its log says why |
| Admin login fails | OAuth app callback URL; `NEXTAUTH_URL` in Vercel |
| Signup emails not arriving | Resend → Logs (sent? bounced?); daily limit reached? |
| Mail to hello@ not arriving | Cloudflare → Email Routing → Activity log |
| Cannot send as hello@ from Gmail | Gmail SMTP key in Resend still exists? |
| HTTPS error on the domain | Cloudflare records for the site must be DNS only (grey cloud) |
