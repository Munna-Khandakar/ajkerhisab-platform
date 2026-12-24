import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// An explicit inventory keeps credentials, review notes and local app bindings out of uploads.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const source = resolve(root, 'integrations/chatgpt/ajkerhisab');
const files = ['plugin.json', 'mcp.json', 'assets/icon.png'];
const flags = new Set(process.argv.slice(2));
assert(
  [...flags].every((flag) => ['--check', '--draft'].includes(flag)),
  'Unknown option',
);

function containedFile(path) {
  const absolute = resolve(source, path);
  const inside = relative(realpathSync(source), realpathSync(absolute));
  assert(!inside.startsWith('..') && !isAbsolute(inside), `Outside plugin: ${path}`);
  assert(lstatSync(absolute).isFile(), `Expected a regular file: ${path}`);
  return readFileSync(absolute);
}

function https(value) {
  if (typeof value !== 'string' || value.length > 1024) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

const plugin = JSON.parse(containedFile('plugin.json'));
const mcp = JSON.parse(containedFile('mcp.json'));
const openai = plugin.extensions?.['com.openai'];
const listing = openai?.interface;
const review = openai?.review;
const publication = openai?.publication;
assert.equal(plugin.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
assert.equal(plugin.name, 'ajkerhisab');
assert.match(plugin.version, /^\d+\.\d+\.\d+$/);
assert.equal(plugin.apps, undefined, 'Public uploads cannot contain app bindings');
assert.equal(openai.apps, undefined, 'Public uploads cannot contain app bindings');
for (const [field, max] of [
  ['displayName', 30],
  ['shortDescription', 30],
  ['longDescription', 4000],
]) {
  assert(typeof listing[field] === 'string' && listing[field].trim(), `Missing ${field}`);
  assert([...listing[field]].length <= max, `${field} exceeds ${max} characters`);
}
assert.equal(listing.category, 'Finance');
assert(Array.isArray(listing.defaultPrompt));
assert(listing.defaultPrompt.length >= 1 && listing.defaultPrompt.length <= 3);
const prompts = listing.defaultPrompt.map((prompt) => {
  assert(typeof prompt === 'string' && prompt.trim() && !/[\r\n]/.test(prompt));
  assert([...prompt].length <= 128, 'Default prompt exceeds 128 characters');
  return prompt.trim().replace(/\s+/g, ' ');
});
assert.equal(new Set(prompts).size, prompts.length, 'Duplicate default prompts');
assert.equal(listing.logo, './assets/icon.png');
assert.equal(listing.composerIcon, './assets/icon.png');
const icon = containedFile('assets/icon.png');
assert(icon.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
assert.equal(icon.readUInt32BE(16), icon.readUInt32BE(20), 'Icon must be square');
assert(icon.readUInt32BE(16) >= 256 && icon.readUInt32BE(16) <= 4096);
assert(icon.length <= 5 * 1024 * 1024, 'Icon exceeds 5 MiB');

assert.equal(mcp.$schema, 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
assert.deepEqual(Object.keys(mcp.mcpServers), ['ajkerhisab']);
const server = mcp.mcpServers.ajkerhisab;
assert.equal(server.type, 'streamable-http');
assert.equal(server.url, 'https://api.ajkerhisab.com/mcp');
assert.equal(server.headers, undefined, 'Do not package credentials or static headers');
assert.deepEqual(server.extensions['com.openai'].auth, {
  type: 'oauth',
  authorizationUrl: 'https://app.ajkerhisab.com/api/auth/oauth2/authorize',
  tokenUrl: 'https://app.ajkerhisab.com/api/auth/oauth2/token',
  client: { mode: 'cimd' },
});

assert.equal(review.test_cases.positive.length, 5);
assert.equal(review.test_cases.negative.length, 3);
for (const [kind, fields] of [
  ['positive', ['description', 'prompt', 'tools_triggered', 'expected_behavior']],
  ['negative', ['description', 'prompt']],
]) {
  for (const test of review.test_cases[kind]) {
    for (const field of fields) assert(typeof test[field] === 'string' && test[field].trim());
  }
}
assert.equal(review.commerce, false);
assert(publication.release_notes?.trim(), 'Missing release notes');

// These are missing facts, not placeholders. Draft mode retains the omissions honestly.
const gaps = [];
if (!listing.developerName?.trim()) gaps.push('Verified publisher name');
else {
  assert([...listing.developerName].length <= 80);
  assert.equal(plugin.author?.name, listing.developerName, 'Publisher names must match');
}
for (const field of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) {
  if (!listing[field]) gaps.push(`Published and verified ${field}`);
  else assert(https(listing[field]), `Invalid HTTPS URL: ${field}`);
}
if (!review.demo_recording_url) gaps.push('Recorded, hosted and verified demo URL');
else assert(https(review.demo_recording_url), 'Invalid demo URL');
if (!Object.hasOwn(publication, 'countries')) gaps.push('Explicit country availability decision');
else assert(Array.isArray(publication.countries), 'Countries must be an array (empty = all)');

console.log('Manifest, OAuth configuration, review-case structure and icon checks passed.');
for (const gap of gaps) console.log(`Missing: ${gap}`);
console.log(
  'URL contents, reviewer login, live cases and portal checks require separate verification.',
);
if (!flags.has('--draft') && gaps.length) {
  console.error(
    'Submission metadata is incomplete. Use --draft only for an incomplete review copy.',
  );
  process.exitCode = 1;
} else if (!flags.has('--check')) {
  const output = resolve(root, 'dist/plugins');
  mkdirSync(output, { recursive: true });
  const archive = resolve(
    output,
    `ajkerhisab-${plugin.version}${flags.has('--draft') ? '-draft' : ''}.zip`,
  );
  for (const file of files) containedFile(file);
  rmSync(archive, { force: true });
  execFileSync('zip', ['-X', '-q', archive, ...files], { cwd: source });
  const inventory = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' })
    .trim()
    .split('\n');
  assert.deepEqual(inventory.sort(), [...files].sort(), 'Unexpected archive contents');
  for (const file of files) {
    assert(execFileSync('unzip', ['-p', archive, file]).equals(containedFile(file)));
  }
  console.log(`${flags.has('--draft') ? 'INCOMPLETE DRAFT' : 'Package built'}: ${archive}`);
  console.log('Read docs/engineering/CHATGPT-PLUGIN-SUBMISSION.md before any portal upload.');
}
