import { loadDbEnv, requireDatabaseUrl } from '../env.js';
import { runMigrations } from '../migrate.js';

loadDbEnv();
const url = requireDatabaseUrl(
  process.argv.includes('--test') ? 'TEST_DATABASE_URL' : 'DATABASE_URL',
);
const started = Date.now();
await runMigrations(url);
console.warn(
  `✔ Migrations applied to ${new URL(url).pathname.slice(1)} in ${Date.now() - started} ms`,
);
