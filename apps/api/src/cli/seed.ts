/**
 * Development scenarios: `pnpm db:seed` (after the reference data). Never for production:
 * it refuses NODE_ENV=production, and a database that isn't on this machine unless run with
 * `--allow-remote` (e.g. a disposable staging copy). All data is synthetic.
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed development scenarios with NODE_ENV=production.');
  process.exit(1);
}
if (existsSync('.env')) process.loadEnvFile('.env');

let host = '';
try {
  host = new URL(process.env.DATABASE_URL ?? '').hostname;
} catch {
  // Reported below.
}
const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
if (!local && !process.argv.includes('--allow-remote')) {
  console.error(
    `Refusing to seed: DATABASE_URL points to "${host || 'nothing'}", not this machine. ` +
      'Pass --allow-remote only for a disposable database.',
  );
  process.exit(1);
}

const { createApp } = await import('../bootstrap.js');
const { seedScenarios, scenarios } = await import('../dev/scenarios.js');
const { app } = await createApp();
app.useLogger(['error', 'warn']);
await app.init();
try {
  const results = await seedScenarios(app);
  for (const r of results) {
    const about = scenarios.find((s) => s.key === r.key)?.description ?? '';
    console.warn(
      r.status === 'created'
        ? `✔ ${r.key}: ${r.email} — ${about} (${r.accounts} accounts, ${r.transactions} transactions, ${r.budgets} budgets, ${r.goals} savings goals, ${r.recurring} recurring, ${r.bills} bills, ${r.debts} debts)`
        : `• ${r.key}: ${r.email} already exists, left as it is (pnpm dev:reset starts over)`,
    );
  }
  console.warn(
    'Sign in with one of these emails; the magic link arrives in Mailpit (http://localhost:8025).',
  );
} finally {
  await app.close();
}
