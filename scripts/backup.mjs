// Copy the whole site's data into a folder: every database table as JSON, each post as a
// readable Markdown file, and every uploaded image. Run nightly by the private backup repo.
//
//   node scripts/backup.mjs <folder>
//
// Reads DATABASE_URL (and BLOB_READ_WRITE_TOKEN for images) from the environment or .env.local.
// Images already in the folder are not downloaded again, and images deleted from the site are
// kept. Database files are rewritten on every run; the backup repo's git history keeps old ones.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { list } from '@vercel/blob';
import pg from 'pg';
import { SKIP_TABLES, blobFilePath, ident, keepDatesAsText, postMarkdown } from './backup-lib.mjs';
import { databaseUrl } from './env.mjs';

const target = process.argv[2];
if (!target) {
  console.error('Usage: node scripts/backup.mjs <folder>');
  process.exit(1);
}
const root = path.resolve(target);
const json = (v) => `${JSON.stringify(v, null, 2)}\n`;

keepDatesAsText();
const pool = new pg.Pool({ connectionString: databaseUrl(), max: 1 });

async function backupDatabase() {
  const { rows: tables } = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  const { rows: keys } = await pool.query(
    `SELECT tc.table_name, kcu.column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
     WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'
     ORDER BY kcu.ordinal_position`,
  );

  const dbDir = path.join(root, 'db');
  const postsDir = path.join(root, 'posts');
  await rm(dbDir, { recursive: true, force: true });
  await rm(postsDir, { recursive: true, force: true });
  await mkdir(dbDir, { recursive: true });
  await mkdir(postsDir, { recursive: true });

  const counts = {};
  for (const { table_name: table } of tables) {
    if (SKIP_TABLES.has(table)) continue;
    const pk = keys.filter((k) => k.table_name === table).map((k) => ident(k.column_name));
    // Ordered by primary key so unchanged data gives byte-identical files (small git diffs).
    const order = pk.length ? ` ORDER BY ${pk.join(', ')}` : '';
    const { rows } = await pool.query(`SELECT * FROM ${ident(table)}${order}`);
    await writeFile(path.join(dbDir, `${table}.json`), json(rows));
    counts[table] = rows.length;
    if (table === 'posts') {
      for (const p of rows) {
        const name = String(p.slug).replace(/[^a-z0-9-]/gi, '-') || `post-${p.id}`;
        await writeFile(path.join(postsDir, `${name}.md`), postMarkdown(p));
      }
    }
  }

  // Which migrations the data was taken at, so a restore can match the schema.
  let migrations = [];
  try {
    ({ rows: migrations } = await pool.query(
      'SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at',
    ));
  } catch {
    // No migrations table (should not happen on a migrated database); the data is still saved.
  }
  await writeFile(
    path.join(dbDir, '_meta.json'),
    json({ tables: counts, migrations: migrations.map((m) => m.hash) }),
  );
  return counts;
}

async function download(url, attempts = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (i >= attempts) throw new Error(`Download failed for ${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

async function backupImages() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    console.log('Images: skipped (BLOB_READ_WRITE_TOKEN is not set).');
    return null;
  }
  const blobDir = path.join(root, 'blob');
  const manifestFile = path.join(blobDir, 'manifest.json');
  // The manifest keeps entries for images since deleted from the site, like the files.
  const manifest = new Map();
  if (existsSync(manifestFile)) {
    for (const e of JSON.parse(await readFile(manifestFile, 'utf8'))) manifest.set(e.pathname, e);
  }

  let cursor;
  let downloaded = 0;
  let inStore = 0;
  do {
    const page = await list({ cursor, limit: 1000, token });
    for (const b of page.blobs) {
      inStore++;
      const file = blobFilePath(blobDir, b.pathname);
      const have = existsSync(file) ? (await stat(file)).size : -1;
      if (have !== b.size) {
        const body = await download(b.url);
        if (body.length !== b.size) throw new Error(`Size mismatch for ${b.pathname}: ${body.length} vs ${b.size}`);
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(file, body);
        downloaded++;
      }
      manifest.set(b.pathname, {
        pathname: b.pathname,
        url: b.url,
        size: b.size,
        uploadedAt: new Date(b.uploadedAt).toISOString(),
      });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  await mkdir(blobDir, { recursive: true });
  const entries = [...manifest.values()].sort((a, b) => a.pathname.localeCompare(b.pathname));
  await writeFile(manifestFile, json(entries));
  return { inStore, downloaded, kept: entries.length };
}

try {
  const counts = await backupDatabase();
  console.log('Database:', Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(', '));
  const images = await backupImages();
  if (images) {
    console.log(`Images: ${images.inStore} on the site, ${images.downloaded} downloaded, ${images.kept} kept in total.`);
  }
} catch (err) {
  console.error('Backup failed:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
