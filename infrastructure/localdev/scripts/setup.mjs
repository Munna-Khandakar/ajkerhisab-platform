#!/usr/bin/env node
// pnpm dev:setup — idempotent local environment bootstrap.
//   --seed      load development seed data without asking
//   --no-seed   skip the seed prompt
import { resolve } from 'node:path';
import {
  ask,
  bold,
  compose,
  localdevDir,
  ok,
  readEnvFile,
  repoRoot,
  requireDocker,
  run,
  step,
  syncEnvFile,
  warn,
} from './lib.mjs';

const args = new Set(process.argv.slice(2));

step('Checking prerequisites');
const [major] = process.versions.node.split('.').map(Number);
if (major !== 26) {
  warn(
    `Node.js ${process.versions.node} detected; this repository targets Node.js 26 (see .nvmrc). Run \`nvm use\`.`,
  );
} else ok(`Node.js ${process.versions.node}`);
requireDocker();

step('Local environment files (existing values are never changed; new settings are appended)');
const envFiles = [
  ['infrastructure/localdev/.env.example', 'infrastructure/localdev/.env'],
  ['apps/api/.env.example', 'apps/api/.env'],
  ['apps/web/.env.example', 'apps/web/.env.local'],
  ['apps/marketing/.env.example', 'apps/marketing/.env'],
  ['packages/db/.env.example', 'packages/db/.env'],
];
for (const [example, target] of envFiles)
  syncEnvFile(resolve(repoRoot, example), resolve(repoRoot, target));

step('Starting Docker infrastructure and waiting for health checks');
compose(['up', '--detach', '--wait']);
ok('PostgreSQL and Mailpit are healthy');

step('Applying database migrations');
run('pnpm', ['db:migrate']);
run('pnpm', ['--filter', '@ajkerhisab/db', 'run', 'db:migrate', '--test']);

step('Development seed data');
let seed = args.has('--seed');
if (!seed && !args.has('--no-seed')) {
  seed = /^y(es)?$/i.test(await ask('  Load development seed data? [y/N] '));
}
if (seed) run('pnpm', ['db:seed']);
else ok('Skipped (run `pnpm db:seed` any time)');

step('External credentials');
const apiEnv = readEnvFile(resolve(repoRoot, 'apps/api/.env'));
if (apiEnv.GOOGLE_CLIENT_ID && apiEnv.GOOGLE_CLIENT_SECRET) ok('Google sign-in is configured');
else
  warn(
    'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set in apps/api/.env — "Continue with Google" stays hidden. Email sign-in works through Mailpit.',
  );

const infra = readEnvFile(resolve(localdevDir, '.env'));
console.log(`
${bold('Ready.')} Start the apps with ${bold('pnpm dev')}:
  Marketing   http://localhost:3000
  Web app     http://localhost:3001
  API         http://localhost:4000  (OpenAPI: /docs, health: /health/ready)
  Mailpit     http://localhost:${infra.MAILPIT_WEB_PORT ?? 8025}
`);
