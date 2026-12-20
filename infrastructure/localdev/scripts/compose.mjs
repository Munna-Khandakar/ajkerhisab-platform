#!/usr/bin/env node
// pnpm dev:infra | dev:stop | dev:logs — thin wrapper around docker compose.
import { compose, requireDocker } from './lib.mjs';

const [command = 'up', ...rest] = process.argv.slice(2);
requireDocker();

switch (command) {
  case 'up':
    // --wait blocks until every started service reports healthy.
    compose(['up', '--detach', '--wait', ...rest]);
    compose(['ps']);
    break;
  case 'stop':
    compose(['stop', ...rest]);
    break;
  case 'logs':
    compose(['logs', '--follow', '--tail', '100', ...rest]);
    break;
  case 'ps':
    compose(['ps', ...rest]);
    break;
  default:
    console.error(`Unknown command "${command}". Use: up | stop | logs | ps`);
    process.exit(1);
}
