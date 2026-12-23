import { seedGuard } from './seed-guard.js';

const staging = {
  NODE_ENV: 'production',
  DEMO_SEED_ALLOWED: 'true',
  WEB_ORIGIN: 'https://app-staging.ajkerhisab.com',
  DATABASE_URL: 'postgresql://u:p@ajker-hisab-db-abc123:5432/ajkerhisab',
};

describe('seed guard', () => {
  it('allows a local development database, and a remote one only with --allow-remote', () => {
    const dev = {
      NODE_ENV: 'development',
      DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/ajkerhisab',
    };
    expect(seedGuard(dev, [])).toEqual({ ok: true });
    const remote = { ...dev, DATABASE_URL: 'postgres://u:p@db.example.test:5432/x' };
    expect(seedGuard(remote, []).ok).toBe(false);
    expect(seedGuard(remote, ['--allow-remote'])).toEqual({ ok: true });
  });

  it('allows staging only with the flag, the variable and a staging host together', () => {
    expect(seedGuard(staging, ['--staging'])).toEqual({ ok: true });
    expect(seedGuard(staging, []).ok).toBe(false);
    expect(seedGuard(staging, ['--allow-remote']).ok).toBe(false);
    expect(seedGuard({ ...staging, DEMO_SEED_ALLOWED: undefined }, ['--staging']).ok).toBe(false);
    expect(seedGuard({ ...staging, DEMO_SEED_ALLOWED: '1' }, ['--staging']).ok).toBe(false);
  });

  it('refuses production even with the flag and the variable', () => {
    const production = { ...staging, WEB_ORIGIN: 'https://app.ajkerhisab.com' };
    const result = seedGuard(production, ['--staging']);
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.reason).toContain('not a staging host');
    expect(seedGuard({ ...staging, WEB_ORIGIN: 'not a url' }, ['--staging']).ok).toBe(false);
  });
});
