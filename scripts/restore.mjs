// Load a backup made by backup.mjs into a database. REPLACES the data in every table the
// backup contains.
//
//   node scripts/restore.mjs <backup-folder> --yes [--images]
//
// Uses DATABASE_URL from the environment or .env.local (your local database by default). The
// target must already have the tables: run `npm run db:migrate` against it first.
// --images uploads the backup's images to the Blob store in BLOB_READ_WRITE_TOKEN and points
// the restored posts at them. Only needed when the original images are gone.
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { put } from '@vercel/blob';
import pg from 'pg';
import {
  SKIP_TABLES,
  blobFilePath,
  contentTypeFor,
  ident,
  keepDatesAsText,
  rewriteUrls,
  sortTablesByDependency,
} from './backup-lib.mjs';
import { databaseUrl } from './env.mjs';

const args = process.argv.slice(2);
const folder = args.find((a) => !a.startsWith('--'));
if (!folder || !args.includes('--yes')) {
  console.error('Usage: node scripts/restore.mjs <backup-folder> --yes [--images]');
  console.error('This replaces the data in the target database. Add --yes to confirm.');
  process.exit(1);
}
const root = path.resolve(folder);
const dbDir = path.join(root, 'db');
if (!existsSync(dbDir)) {
  console.error(`No db/ folder in ${root}. Is this a backup?`);
  process.exit(1);
}

const url = databaseUrl();
const { hostname, pathname } = new URL(url);
console.log(`Restoring ${root}\n   into ${hostname}${pathname}`);

keepDatesAsText();
const pool = new pg.Pool({ connectionString: url, max: 1 });

async function loadBackup() {
  const data = new Map();
  for (const file of (await readdir(dbDir)).sort()) {
    if (!file.endsWith('.json') || file.startsWith('_')) continue;
    const table = file.slice(0, -'.json'.length);
    if (SKIP_TABLES.has(table)) continue;
    data.set(table, JSON.parse(await readFile(path.join(dbDir, file), 'utf8')));
  }
  return data;
}

/** Uploads every backed-up image and returns old URL → new URL. */
async function uploadImages() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error('--images needs BLOB_READ_WRITE_TOKEN for the Blob store to upload to.');
  const blobDir = path.join(root, 'blob');
  const manifest = JSON.parse(await readFile(path.join(blobDir, 'manifest.json'), 'utf8'));
  const map = new Map();
  for (const e of manifest) {
    const file = blobFilePath(blobDir, e.pathname);
    if (!existsSync(file)) {
      console.warn(`  missing file, skipped: ${e.pathname}`);
      continue;
    }
    const blob = await put(e.pathname, await readFile(file), {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: contentTypeFor(e.pathname),
      token,
    });
    map.set(e.url, blob.url);
  }
  console.log(`Images: ${map.size} uploaded.`);
  return map;
}

async function restore(data) {
  const client = await pool.connect();
  try {
    const { rows: present } = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    const have = new Set(present.map((r) => r.table_name));
    const missing = [...data.keys()].filter((t) => !have.has(t));
    if (missing.length) {
      throw new Error(`The target has no table ${missing.join(', ')}. Run npm run db:migrate against it first.`);
    }

    const { rows: fks } = await client.query(
      `SELECT conrelid::regclass::text AS "table", confrelid::regclass::text AS "references"
       FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`,
    );
    const strip = (n) => n.replace(/^public\./, '').replace(/^"|"$/g, '');
    const order = sortTablesByDependency(
      [...data.keys()],
      fks.map((f) => ({ table: strip(f.table), references: strip(f.references) })),
    );

    const { rows: columns } = await client.query(
      `SELECT table_name, column_name, data_type, column_default
       FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    const columnsOf = (t) => columns.filter((c) => c.table_name === t);

    await client.query('BEGIN');
    await client.query(`TRUNCATE ${order.map(ident).join(', ')} RESTART IDENTITY CASCADE`);

    for (const table of order) {
      const rows = data.get(table);
      if (rows.length === 0) continue;
      const cols = columnsOf(table);
      const isJson = new Set(cols.filter((c) => c.data_type === 'json' || c.data_type === 'jsonb').map((c) => c.column_name));
      const known = new Set(cols.map((c) => c.column_name));
      const names = Object.keys(rows[0]);
      const unknown = names.filter((n) => !known.has(n));
      if (unknown.length) throw new Error(`Table ${table} has no column ${unknown.join(', ')} (schema changed?)`);

      for (let i = 0; i < rows.length; i += 200) {
        const batch = rows.slice(i, i + 200);
        const params = [];
        const tuples = batch.map((row) => {
          const slots = names.map((n) => {
            const v = row[n];
            params.push(isJson.has(n) && v !== null ? JSON.stringify(v) : v);
            return `$${params.length}`;
          });
          return `(${slots.join(', ')})`;
        });
        await client.query(
          `INSERT INTO ${ident(table)} (${names.map(ident).join(', ')}) VALUES ${tuples.join(', ')}`,
          params,
        );
      }

      // Continue id counters after the restored rows, so new rows do not collide with them.
      for (const c of cols.filter((x) => String(x.column_default ?? '').startsWith('nextval('))) {
        await client.query(
          `SELECT setval(pg_get_serial_sequence($1, $2), COALESCE(MAX(${ident(c.column_name)}), 0) + 1, false) FROM ${ident(table)}`,
          [ident(table), c.column_name],
        );
      }
    }
    await client.query('COMMIT');
    return order.map((t) => `${t} ${data.get(t).length}`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

try {
  let data = await loadBackup();
  if (args.includes('--images')) {
    const map = await uploadImages();
    data = new Map([...data].map(([t, rows]) => [t, rewriteUrls(rows, map)]));
  }
  const summary = await restore(data);
  console.log('Restored:', summary.join(', '));
} catch (err) {
  console.error('Restore failed:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
