#!/usr/bin/env node
// Prints the Dokploy "Watch Paths" for each deployable app, derived from workspace
// dependencies (direct and transitive). Run after adding/removing a workspace dependency:
//   node infrastructure/docker/watch-paths.mjs            # human-readable
//   node infrastructure/docker/watch-paths.mjs --check    # exit 1 if DEPLOYMENT.md is stale
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const apps = { marketing: '@ajkerhisab/marketing', web: '@ajkerhisab/web', api: '@ajkerhisab/api' };

// Files that affect every image build.
const shared = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'turbo.json',
  '.nvmrc',
  '.dockerignore',
];

const workspaces = new Map();
for (const group of ['apps', 'packages']) {
  for (const dir of readdirSync(join(root, group))) {
    const file = join(root, group, dir, 'package.json');
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    workspaces.set(pkg.name, { dir: `${group}/${dir}`, pkg });
  }
}

function closure(name, seen = new Set()) {
  if (seen.has(name)) return seen;
  seen.add(name);
  const { pkg } = workspaces.get(name);
  // devDependencies count too: they take part in the build (e.g. @ajkerhisab/config).
  for (const deps of [pkg.dependencies, pkg.devDependencies]) {
    for (const [dep, range] of Object.entries(deps ?? {})) {
      if (String(range).startsWith('workspace:') && workspaces.has(dep)) closure(dep, seen);
    }
  }
  return seen;
}

const result = {};
for (const [app, name] of Object.entries(apps)) {
  const dirs = [...closure(name)].map((n) => `${workspaces.get(n).dir}/**`).sort();
  const docker = [`infrastructure/docker/${app}.Dockerfile`];
  if (app === 'marketing') docker.push('infrastructure/docker/marketing.nginx.conf');
  result[app] = [...dirs, ...docker, ...shared];
}

if (process.argv.includes('--check')) {
  const doc = readFileSync(join(root, 'docs/engineering/DEPLOYMENT.md'), 'utf8');
  const missing = Object.entries(result).flatMap(([app, paths]) =>
    paths.filter((p) => !doc.includes(`\`${p}\``)).map((p) => `${app}: ${p}`),
  );
  if (missing.length) {
    console.error(`DEPLOYMENT.md watch paths are stale. Missing:\n  ${missing.join('\n  ')}`);
    process.exit(1);
  }
  console.log('Watch paths in DEPLOYMENT.md are up to date.');
} else {
  for (const [app, paths] of Object.entries(result))
    console.log(`\n${app}\n  ${paths.join('\n  ')}`);
}
