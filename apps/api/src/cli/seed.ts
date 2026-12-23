/**
 * Development scenarios: `pnpm db:seed` (after the reference data). All data is synthetic.
 * Never for production. Locally it needs a database on this machine (or `--allow-remote` for a
 * disposable one); on staging, inside the API container, run `node dist/cli/seed.js --staging`
 * with DEMO_SEED_ALLOWED=true set on that environment only (see seed-guard.ts).
 */
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { seedGuard } from './seed-guard.js';

if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');

const guard = seedGuard(process.env, process.argv.slice(2));
if (!guard.ok) {
  console.error(guard.reason);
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
    "Sign in with one of these emails; the link arrives in this environment's Mailpit inbox.",
  );
} finally {
  await app.close();
}
