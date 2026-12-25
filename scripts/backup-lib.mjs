// Pure helpers shared by backup.mjs and restore.mjs (and unit-tested in tests/backup.test.ts).
import path from 'node:path';
import pg from 'pg';

/** Short-lived counters that are not worth keeping or restoring. */
export const SKIP_TABLES = new Set(['rate_limits']);

/**
 * Keep dates and timestamps exactly as Postgres prints them. Parsed into JS Dates they would be
 * shifted by the machine's time zone (a `date` becomes the day before east of UTC).
 */
export function keepDatesAsText() {
  for (const oid of [1082, 1114, 1184]) pg.types.setTypeParser(oid, (v) => v);
}

/** Double-quoted SQL identifier. */
export const ident = (name) => `"${String(name).replaceAll('"', '""')}"`;

/**
 * Orders tables so every table comes after the tables it references (parents first).
 * `fks` is a list of { table, references }; references outside `tables` are ignored.
 */
export function sortTablesByDependency(tables, fks) {
  const set = new Set(tables);
  const deps = new Map(tables.map((t) => [t, new Set()]));
  for (const { table, references } of fks) {
    if (set.has(table) && set.has(references) && table !== references) deps.get(table).add(references);
  }
  const order = [];
  const state = new Map(); // 1 = visiting, 2 = done
  const visit = (t) => {
    if (state.get(t) === 2) return;
    if (state.get(t) === 1) throw new Error(`Foreign keys form a cycle at table ${t}`);
    state.set(t, 1);
    for (const d of [...deps.get(t)].sort()) visit(d);
    state.set(t, 2);
    order.push(t);
  };
  for (const t of [...tables].sort()) visit(t);
  return order;
}

/** Replaces every old URL with its new one in strings, arrays and JSON values of each row. */
export function rewriteUrls(rows, urlMap) {
  const pairs = [...urlMap].filter(([from, to]) => from !== to);
  if (pairs.length === 0) return rows;
  const fix = (s) => pairs.reduce((acc, [from, to]) => acc.split(from).join(to), s);
  const walk = (v) => {
    if (typeof v === 'string') return fix(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return rows.map(walk);
}

/** Where a blob is kept inside the backup folder; refuses paths that would escape it. */
export function blobFilePath(root, pathname) {
  const target = path.resolve(root, pathname);
  if (!pathname || path.isAbsolute(pathname) || !target.startsWith(path.resolve(root) + path.sep)) {
    throw new Error(`Unsafe blob pathname: ${pathname}`);
  }
  return target;
}

const yamlString = (v) => JSON.stringify(v ?? '');

/** A post as a readable Markdown file with front matter (for people; restore uses the JSON). */
export function postMarkdown(p) {
  const lines = [
    '---',
    `title: ${yamlString(p.title)}`,
    `slug: ${yamlString(p.slug)}`,
    `description: ${yamlString(p.description)}`,
    `guide_category: ${yamlString(p.guide_category)}`,
    `status: ${yamlString(p.status)}`,
    `published_at: ${yamlString(p.published_at)}`,
    `updated_at: ${yamlString(p.updated_at)}`,
    `tags: ${JSON.stringify(p.tags ?? [])}`,
    `cover_url: ${yamlString(p.cover_url)}`,
    '---',
    '',
    p.content_md ?? '',
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };

export const contentTypeFor = (pathname) =>
  MIME[pathname.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
