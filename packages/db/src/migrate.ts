import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { migrationsFolder } from './env.js';

/** Arbitrary constant: serializes migrations across concurrent deploys/replicas. */
const MIGRATION_LOCK_ID = '727001';

/**
 * Apply pending migrations while holding a PostgreSQL advisory lock, so two processes can
 * never migrate concurrently. Idempotent: already-applied migrations are skipped.
 */
export async function runMigrations(connectionString: string): Promise<void> {
  const client = new pg.Client({ connectionString, application_name: 'ajkerhisab-migrate' });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID]);
    try {
      await migrate(drizzle({ client }), { migrationsFolder });
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]);
    }
  } finally {
    await client.end();
  }
}
