/**
 * Migrations alone: `node dist/cli/migrate.js`. Containers normally migrate as they start
 * (`dist/cli/start.js`); use this to migrate by hand, for example before a restore drill.
 * Safe if run twice: migrations are serialized with an advisory lock.
 */
import { runMigrations } from '@ajkerhisab/db';

const url = process.env.DATABASE_URL;
if (!url || !/^postgres(ql)?:\/\//.test(url)) {
  console.error('DATABASE_URL is missing or not a postgres:// URL');
  process.exit(1);
}
const started = Date.now();
await runMigrations(url);
console.warn(`Migrations applied in ${Date.now() - started} ms`);
