#!/usr/bin/env node
// pnpm dev:reset — DESTRUCTIVE: deletes local Docker volumes (all local database data),
// then runs setup again. Requires typing "reset" (or --yes for scripted use).
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { ask, bold, compose, fail, localdevDir, red, requireDocker, warn } from './lib.mjs';

const args = process.argv.slice(2);
requireDocker();

console.log(
  `\n${red(bold('This permanently deletes the local development database and other localdev volumes.'))}`,
);
warn(
  'Only the Docker volumes of the "ajkerhisab-localdev" project are affected. Your .env files are kept.',
);

if (!args.includes('--yes')) {
  const answer = await ask('  Type "reset" to continue: ');
  if (answer !== 'reset') {
    fail('Aborted. Nothing was changed.');
    process.exit(1);
  }
}

compose(['down', '--volumes', '--remove-orphans']);
const setup = spawnSync(
  process.execPath,
  [resolve(localdevDir, 'scripts/setup.mjs'), ...args.filter((a) => a !== '--yes')],
  {
    stdio: 'inherit',
  },
);
process.exit(setup.status ?? 1);
