// Apply pending SQL migrations from ./drizzle. Safe to run repeatedly.
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { databaseUrl } from './env.mjs';

const pool = new pg.Pool({ connectionString: databaseUrl(), max: 1 });
const run = () => migrate(drizzle(pool), { migrationsFolder: './drizzle' });
try {
  // Two builds of one push can migrate at the same moment. The one that loses finds nothing left to do.
  await run().catch(run);
  console.log('Migrations applied.');
} catch (err) {
  console.error('Migration failed:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
