// Shared helpers for the localdev scripts. Node.js built-ins only.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

export const localdevDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const repoRoot = resolve(localdevDir, '../..');

const color = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
export const green = color(32);
export const yellow = color(33);
export const red = color(31);
export const bold = color(1);
export const dim = color(2);

export const step = (msg) => console.log(`\n${bold('▸')} ${bold(msg)}`);
export const ok = (msg) => console.log(`  ${green('✔')} ${msg}`);
export const warn = (msg) => console.log(`  ${yellow('!')} ${msg}`);
export const fail = (msg) => console.error(`  ${red('✖')} ${msg}`);

/** Run a command with inherited stdio; exit on failure unless `allowFailure`. */
export function run(cmd, args, { cwd = repoRoot, allowFailure = false, quiet = false } = {}) {
  const result = spawnSync(cmd, args, { cwd, stdio: quiet ? 'pipe' : 'inherit', encoding: 'utf8' });
  if (result.error) {
    if (allowFailure) return result;
    fail(`${cmd} could not be started: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0 && !allowFailure) {
    fail(`${cmd} ${args.join(' ')} exited with code ${result.status}`);
    process.exit(result.status ?? 1);
  }
  return result;
}

/** `docker compose` bound to infrastructure/localdev and its .env. */
export function compose(args, options = {}) {
  const envFile = resolve(localdevDir, '.env');
  const base = [
    'compose',
    '--project-directory',
    localdevDir,
    '-f',
    resolve(localdevDir, 'compose.yaml'),
  ];
  if (existsSync(envFile)) base.push('--env-file', envFile);
  return run('docker', [...base, ...args], options);
}

/** Placeholders in .env.example files that setup replaces with fresh random values. */
const GENERATED = { BETTER_AUTH_SECRET: () => randomBytes(32).toString('base64') };
const PLACEHOLDER = /^replace-me/;

function fillGenerated(text) {
  return text.replace(/^([A-Z0-9_]+)=(.*)$/gm, (line, key, value) =>
    GENERATED[key] && PLACEHOLDER.test(value) ? `${key}=${GENERATED[key]()}` : line,
  );
}

/**
 * Create target from example when missing (generating secrets). When the target exists, its
 * values are never changed: only keys that are new in the example are appended.
 */
export function syncEnvFile(example, target) {
  const rel = relative(repoRoot, target);
  if (!existsSync(target)) {
    writeFileSync(target, fillGenerated(readFileSync(example, 'utf8')));
    ok(`${rel} ${dim('(created from example)')}`);
    return;
  }
  const current = readEnvFile(target);
  const missing = readFileSync(example, 'utf8')
    .split('\n')
    .filter((line) => {
      const m = /^([A-Z0-9_]+)=/.exec(line);
      return m && !(m[1] in current);
    });
  if (missing.length === 0) {
    ok(`${rel} ${dim('(kept existing)')}`);
    return;
  }
  appendFileSync(
    target,
    `\n# Added by pnpm dev:setup (new settings; existing values untouched)\n${fillGenerated(missing.join('\n'))}\n`,
  );
  ok(`${rel} ${dim(`(kept existing, added ${missing.map((l) => l.split('=')[0]).join(', ')})`)}`);
}

/** Parse KEY=VALUE lines (no interpolation). */
export function readEnvFile(file) {
  if (!existsSync(file)) return {};
  const env = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match) env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
  return env;
}

export async function ask(question) {
  if (!process.stdin.isTTY) return '';
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

export function requireDocker() {
  const result = run('docker', ['info', '--format', '{{.ServerVersion}}'], {
    quiet: true,
    allowFailure: true,
  });
  if (result.error || result.status !== 0) {
    fail('Docker is not running. Start Docker Desktop (or the Docker daemon) and try again.');
    process.exit(1);
  }
  ok(`Docker ${result.stdout.trim()}`);
}
