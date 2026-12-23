/**
 * Whether the development scenarios (synthetic demo users and data) may be seeded here.
 *
 * - Locally (any NODE_ENV but production): only into a database on this machine, unless
 *   `--allow-remote` says the remote one is disposable.
 * - Staging runs with NODE_ENV=production, so it needs three keys at once: the environment
 *   variable `DEMO_SEED_ALLOWED=true` (set only on the staging API), the `--staging` flag, and a
 *   `WEB_ORIGIN` whose host contains "staging". Production has none of them and is refused.
 */
export function seedGuard(
  env: Record<string, string | undefined>,
  argv: readonly string[],
): { ok: true } | { ok: false; reason: string } {
  if (env.NODE_ENV === 'production') {
    if (!argv.includes('--staging')) {
      return {
        ok: false,
        reason:
          'Refusing to seed development scenarios with NODE_ENV=production. On staging, run with --staging.',
      };
    }
    if (env.DEMO_SEED_ALLOWED !== 'true') {
      return {
        ok: false,
        reason: 'Refusing to seed: DEMO_SEED_ALLOWED=true is not set in this environment.',
      };
    }
    let webHost = '';
    try {
      webHost = new URL(env.WEB_ORIGIN ?? '').hostname;
    } catch {
      // Reported below.
    }
    if (!webHost.includes('staging')) {
      return {
        ok: false,
        reason: `Refusing to seed: WEB_ORIGIN host "${webHost || 'nothing'}" is not a staging host.`,
      };
    }
    return { ok: true };
  }

  let host = '';
  try {
    host = new URL(env.DATABASE_URL ?? '').hostname;
  } catch {
    // Reported below.
  }
  const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
  if (!local && !argv.includes('--allow-remote')) {
    return {
      ok: false,
      reason:
        `Refusing to seed: DATABASE_URL points to "${host || 'nothing'}", not this machine. ` +
        'Pass --allow-remote only for a disposable database.',
    };
  }
  return { ok: true };
}
