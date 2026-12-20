import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { migrationsFolder } from './env.js';
import * as schema from './schema/index.js';
import { seedReferenceData } from './seed/index.js';

/** Arbitrary constant: serializes migrations across concurrent deploys/replicas. */
const MIGRATION_LOCK_ID = '727001';

/**
 * Apply pending migrations, then upsert reference data (the feature catalog), while holding a
 * PostgreSQL advisory lock so two processes never migrate concurrently. Idempotent:
 * applied migrations are skipped and reference data is upserted, never deleted.
 */
export async function runMigrations(connectionString: string): Promise<void> {
  const client = new pg.Client({ connectionString, application_name: 'ajkerhisab-migrate' });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID]);
    try {
      await migrate(drizzle({ client }), { migrationsFolder });
      await seedReferenceData(drizzle({ client, schema, casing: 'snake_case' }));
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]);
    }
  } finally {
    await client.end();
  }
}
