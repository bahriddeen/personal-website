# MOVING — how to move the site to another server

A plan for later, written on 2026-12-25. Nothing in it has been done yet. Prices, free plans and
menus change, so check those first.

The easiest way to use it: open this project in Claude Code and write *"Read MOVING.md and move the
site with me, step by step."*

## Why move, and where to

The code and the database run in Washington. Vercel answers people in Tashkent from Hong Kong.
"Now" was measured from a Mac in Tashkent on 2026-12-25, for the first page until its text shows. The
two ways are estimates.

| Where the site runs | First page of a visit | One admin click | Cost | Who looks after it |
|---|---|---|---|---|
| **Now:** Vercel and Neon in Washington | 1–1.3 s, often 0.25 s more | 0.46 s | free | Vercel |
| **Way 1:** Vercel and Neon in Singapore | 1–1.3 s | about 0.3 s | free | Vercel |
| **Way 2:** your own server in Uzbekistan | about 0.3–0.5 s | under 0.1 s | monthly fee | you |

- **Only the first page of a visit is slow.** The browser loads the next ones in advance, so they open
  in 0.01–0.03 s, wherever the site runs.
- **Where the extra 0.25 s comes from:** Hong Kong keeps a copy of a page only for a while. When the copy
  is gone, the page comes from the place where the code runs. In a test, that was about half the time.
- **Way 1** makes the admin faster and helps visitors a little.
- **Way 2** is the one that visitors in Uzbekistan would feel. In return, readers abroad wait longer
  than with Vercel, and updates, security, backups and outages become your job.

## What moves and what stays

| Piece | Way 1: Singapore | Way 2: own server |
|---|---|---|
| Posts, subscribers, bookings, settings (database) | Copied to a new Neon database | Copied to Postgres on the server |
| Images (Vercel Blob) | Stay | Stay at first, see *Leaving Vercel completely* |
| Domain | Stays | Two DNS records change |
| Email (Resend, Cloudflare Email Routing, Gmail) | Stays | Stays |
| Admin login (GitHub) | Stays | Stays |
| Links in emails already sent (confirm, unsubscribe) | Keep working | Keep working |
| Nightly backup | Needs the new database address | Has to run on the server |

## Right before the move

1. **Make a fresh backup:** backup repo → Actions → Nightly backup → Run workflow. Wait until it is
   green.
2. **Choose a quiet hour.** Send no newsletter that day, and change nothing in the admin between the
   copy and the switch: what is written to the old database after the copy does not come along.
3. **Stop new bookings:** Admin → Booking → untick *Accept requests*. Signups have no such switch, so
   one that arrives in those minutes is lost. That person has to sign up again.

### Copying the database

Run this in the project folder. `<old>` and `<new>` are the connection strings (for Neon: the direct
one, not the pooled one).

```bash
DATABASE_URL_UNPOOLED="<old>" npm run db:backup -- ~/site-copy
DATABASE_URL_UNPOOLED="<new>" npm run db:migrate
DATABASE_URL_UNPOOLED="<new>" npm run db:restore -- ~/site-copy --yes
```

- Write `DATABASE_URL_UNPOOLED`, not `DATABASE_URL`. If `.env.local` contains the first name, it
  silently wins over a `DATABASE_URL` in the command, and you write into the wrong database.
- **`db:restore` replaces everything in the database it is given.** Never give it `<old>`.
- The backup and the restore each print a number per table. They must match.
- `~/site-copy` contains your subscribers' addresses. Delete it afterwards, and never commit it.

## Way 1: Singapore, on Vercel's free plan

The code and the database have to move **together**. One page asks the database several times, so
code in Singapore with a database in Washington would be slower than today.

1. **Check that Singapore is still the right place:**

   ```bash
   curl -sI https://bahriddin.com/admin/login | grep -i x-vercel-id
   ```

   `hkg1::iad1::…` means that Vercel receives you in Hong Kong and runs the code in Washington.
   Neon has no Hong Kong, and Singapore is the nearest it offers. If the first code is `fra1` by
   then, use Frankfurt in the steps below: `fra1`, and Neon in Frankfurt.
2. **Create the new database:** Vercel → Storage → Create → Neon, free plan, region Singapore. Where
   it asks to connect a project, click *Skip*.
3. **Copy the data:** do *Right before the move*, then *Copying the database*.
4. **Swap the databases:** Vercel → Storage → the old database → Projects → ⋮ next to
   `personal-website` → *Remove Project Connection*. Then open the new database → *Connect to
   Project*, choose the same environments, and leave the connection name empty. Settings →
   Environment Variables must list `DATABASE_URL` again. The live site only notices at the next
   deploy, so go straight on.
   **Do not delete the old database or uninstall the Neon integration: both erase the data.**
5. **Move the code:** add `"regions": ["sin1"]` to `vercel.json` and push to `main`. That deploy uses
   the new region and the new database.
6. **Check** with the list at the end. The command from step 1 must now show `hkg1::sin1::…`.
7. **Backups:** put the new address into the `DATABASE_URL` secret of the backup repo. Otherwise the
   nightly run keeps saving the old database, without any error.
8. After two weeks without problems, delete the old database.

**Undo:** connect the old database again, take `regions` out of `vercel.json`, push. Whatever was
written since the switch is only in the new database, so copy it back first.

## Way 2: your own server

### Choosing one

- Ubuntu LTS with root access over SSH, its own IPv4 address, 2 processor cores, 4 GB of memory and
  40 GB of disk. (The running site used about 400 MB of memory, a build 1 GB or more.)
- **Ask whether traffic from abroad is included.** Readers, GitHub, Resend and the HTTPS certificate
  all need it, and a plan may only include traffic inside the country.
- Ask whether ports 80 and 443 are open.
- Measure before you pay: `ping` a test address of theirs. Two Uzbek websites answered in 24–33 ms
  from Tashkent, Vercel in 163 ms.

### Setting it up

These steps have not been run on a real server yet. Tested on 2026-12-25, on a Mac: the site without
Vercel and behind Caddy, the commands for the database and for updates, and both files below.

1. **Secure the server first.** Sign in with an SSH key only, turn on automatic security updates, and
   open only ports 22, 80 and 443 in the firewall. The database port, 5432, stays closed.
2. **Install** Postgres (16 or newer), git, [Node.js](https://nodejs.org/en/download) (the current LTS
   version) and [Caddy](https://caddyserver.com/docs/install). Caddy is the web server in front of
   the site; it gets and renews the HTTPS certificate by itself.
3. **Create a user and a database**, both named `site`:

   ```bash
   sudo useradd --system --create-home --home-dir /srv/site --shell /bin/bash site
   sudo -u postgres createuser --pwprompt site
   sudo -u postgres createdb --owner site site
   ```

   Use only letters and digits in the password, because it becomes part of an address.

4. **Get the code** and fill in its settings:

   ```bash
   sudo -iu site
   git clone https://github.com/bahriddeen/personal-website.git app && cd app
   npm ci
   touch .env.local && chmod 600 .env.local && nano .env.local
   ```

   `.env.local` needs every variable from the table in [LAUNCH.md](LAUNCH.md) → Hosting, with the
   same values, except `DATABASE_URL=postgres://site:<password>@127.0.0.1:5432/site`. **Leave out all
   other `DATABASE_*` variables:** the scripts would prefer them and write to the old database.
   Vercel does not show a value marked *Sensitive* again. For those, make a new key in Resend, a
   new client secret in the GitHub OAuth app, and a new `NEXTAUTH_SECRET` with
   `openssl rand -base64 32`.
5. **Copy the data** as in *Copying the database*, on the server, with its own database as `<new>`.
   This copy is for trying things out. The live site goes on as before, and step 10 copies again.
6. **Build:** `npm run build`. Pages are built from the database, so the data has to be there first.
7. **Keep it running.** Leave the `site` user with `exit`. Create
   `/etc/systemd/system/site.service`, then run `sudo systemctl enable --now site`:

   ```ini
   [Unit]
   Description=bahriddin.com
   After=network-online.target postgresql.service
   Wants=network-online.target

   [Service]
   User=site
   WorkingDirectory=/srv/site/app
   # `which npm` shows the right path.
   ExecStart=/usr/bin/npm start -- -H 127.0.0.1 -p 3000
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

8. **Put Caddy in front.** Write `/etc/caddy/Caddyfile`, check it with
   `caddy validate --config /etc/caddy/Caddyfile`, then run `sudo systemctl stop caddy`. It must not
   run before the switch: it would ask for an HTTPS certificate that it cannot get yet, and then
   wait longer and longer before it tries again, up to a day.

   ```
   bahriddin.com {
   	encode zstd gzip
   	reverse_proxy 127.0.0.1:3000 {
   		# The spam limits count per visitor address. Without this line anyone could fake theirs.
   		header_up X-Real-IP {remote_host}
   	}
   }

   www.bahriddin.com {
   	redir https://bahriddin.com{uri} 308
   }
   ```

9. **Look at it before the switch:** run `ssh -L 3000:127.0.0.1:3000 <server>` on your computer and
   open http://localhost:3000 in Chrome. Signing in only works after the switch.
10. **Switch the domain:**
    - Do *Right before the move*. Then copy the data and build once more (steps 5 and 6), and run
      `sudo systemctl restart site`.
    - In Cloudflare → DNS, write down the two Vercel records (`bahriddin.com` and `www`), then replace
      each with an A record to the server's IPv4 address. Keep them **DNS only** (grey cloud). With
      the orange cloud on, all visitors seem to come from Cloudflare, share one spam limit, and soon
      nobody can sign up or book a call.
    - As soon as `dig +short bahriddin.com` on your computer shows the server's address, run
      `sudo systemctl start caddy` on the server. It gets the HTTPS certificates by itself. For those
      few minutes the site may not open for some visitors.
11. **Stop Vercel's deploys:** Vercel → Settings → Git, disconnect the repository. Keep the project
    for a few weeks as your way back.

**Undo:** put the two Vercel records back in Cloudflare. Whatever was written on the new server since
the switch is missing in the old database, so copy it back first.

### What is different afterwards

- **A new version no longer goes live by pushing.** Run this on the server. Visitors may see errors
  during the minute that the build takes.

  ```bash
  sudo -iu site bash -c 'cd app && git pull && npm ci && npm run build:vercel'
  sudo systemctl restart site
  ```

  Despite its name, `build:vercel` works anywhere: it updates the database structure, then builds.
- **Backups:** the nightly job in the backup repo cannot reach the database any more. Do not open the
  database port for it. Run `scripts/backup.mjs` on the server every night instead (cron), push the
  folder to the private repo with a deploy key, and switch the old schedule off.
- **Run only one copy of the site.** Publishing refreshes the pages of the copy that got the click; a
  second one would go on showing the old pages.
- **Keep sending email through Resend.** Mail sent directly from a new server lands in spam.

### Leaving Vercel completely

Images are the last piece on Vercel. New ones are uploaded to Vercel Blob, and posts link to them
there. That works from any server, as long as the Vercel account, the Blob store and
`BLOB_READ_WRITE_TOKEN` exist. To leave it too, the code needs three changes:

1. `src/pages/api/admin/upload.ts` only saves to disk during development. Let it save into a folder
   on the server that Caddy serves as `/uploads/`. `public/` does not work for this: Next.js does not
   serve files that are added there while it runs.
2. Copy the old images (`db:backup` puts them in `blob/`) and change their addresses in the database.
   `rewriteUrls` in `scripts/backup-lib.mjs` already does that for a move to another Blob store.
3. Let `scripts/backup.mjs` save that folder instead of the Blob store.

## Check after either move

- [ ] Home, blog list, a post, Free Guides, talks, About and *Book a Call* open, with their images
- [ ] Sign in to the admin, change a post, save: the page shows the change
- [ ] Upload an image
- [ ] Sign up with another address of yours: the email arrives and its link works
- [ ] Turn *Accept requests* on again, book a call, decline it: both emails arrive
- [ ] `/feed.xml`, `/sitemap.xml` and the ⌘K search answer
- [ ] Run a backup and find your test change in it
- [ ] Bring LAUNCH.md up to date: hosting, database, DNS, backups
