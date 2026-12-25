import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { freshDatabase } from './db';

const up = await freshDatabase('migrate');

describe.skipIf(!up)('migrations', () => {
  it('work when Vercel builds one push twice at the same moment', async () => {
    // A folder with one migration that this database has not seen yet.
    const dir = mkdtempSync(path.join(tmpdir(), 'migrate-'));
    onTestFinished(() => rmSync(dir, { recursive: true }));
    mkdirSync(`${dir}/drizzle/meta`, { recursive: true });
    writeFileSync(`${dir}/drizzle/9999_next.sql`, 'create table next_table (id integer);');
    const entries = [{ idx: 0, version: '7', when: Date.UTC(2999, 0), tag: '9999_next', breakpoints: true }];
    writeFileSync(`${dir}/drizzle/meta/_journal.json`, JSON.stringify({ version: '7', dialect: 'postgresql', entries }));

    // Both addresses are set, so the script can never pick up another database.
    const env = { ...process.env, DATABASE_URL_UNPOOLED: process.env.DATABASE_URL };
    const migrate = () =>
      new Promise<number>((done) => {
        execFile('node', [path.resolve('scripts/migrate.mjs')], { cwd: dir, env }, (err) => done(err ? 1 : 0));
      });
    expect(await Promise.all([migrate(), migrate()])).toEqual([0, 0]);
  });
});
