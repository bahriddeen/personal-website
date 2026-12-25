import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { getDb } from '@/lib/db/client';

/** The Docker database from docker-compose.yml. Fixed, so tests can never reach another server. */
const SERVER = 'postgres://postgres:postgres@localhost:54329';

/**
 * Points the app at a fresh, migrated database of its own (one per test file, so files can run
 * in parallel). Returns false when Docker is not running, for `describe.skipIf`.
 */
export async function freshDatabase(name: string): Promise<boolean> {
  const database = `site_test_${name}`;
  const admin = new pg.Client({ connectionString: `${SERVER}/postgres`, connectionTimeoutMillis: 2000 });
  try {
    await admin.connect();
  } catch {
    console.warn(`Database tests skipped (${name}): start Postgres with \`npm run db:up\`.`);
    return false;
  }
  await admin.query(`drop database if exists ${database} with (force)`);
  await admin.query(`create database ${database}`);
  await admin.end();
  process.env.DATABASE_URL = `${SERVER}/${database}`;
  await migrate(getDb(), { migrationsFolder: 'drizzle' });
  return true;
}
