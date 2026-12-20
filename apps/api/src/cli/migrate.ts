/**
 * Production migration entry point: `node dist/cli/migrate.js`.
 * Run once per release, before the new API version starts (Dokploy pre-deploy step).
 * Safe if accidentally run twice: migrations are serialized with an advisory lock.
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
