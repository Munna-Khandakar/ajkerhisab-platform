/**
 * Container entry point (`node dist/cli/start.js`): apply pending migrations and reference data,
 * then start the API in the same process.
 *
 * Dokploy has no step that runs before a new version takes traffic, so each API container
 * migrates as it starts (decided 2026-12-23). That is safe because:
 * - `runMigrations` holds a PostgreSQL advisory lock, so two containers never migrate at once;
 * - migrations are backward compatible (expand → contract), so the version still running keeps
 *   working on the new schema until the new one is healthy;
 * - if a migration fails, this process exits before listening and the old version keeps serving.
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
await import('../main.js');
