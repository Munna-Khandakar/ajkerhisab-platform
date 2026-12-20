import { parseEnv } from './env.js';

const valid = { DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/db' };

describe('parseEnv', () => {
  it('applies safe defaults', () => {
    const env = parseEnv(valid);
    expect(env.PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.OPENAPI_ENABLED).toBe(true);
  });

  it('disables OpenAPI by default in production', () => {
    expect(parseEnv({ ...valid, NODE_ENV: 'production' }).OPENAPI_ENABLED).toBe(false);
    expect(
      parseEnv({ ...valid, NODE_ENV: 'production', OPENAPI_ENABLED: 'true' }).OPENAPI_ENABLED,
    ).toBe(true);
  });

  it('parses CORS origins', () => {
    const env = parseEnv({
      ...valid,
      CORS_ORIGINS: 'http://localhost:3001, https://app.ajkerhisab.com',
    });
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3001', 'https://app.ajkerhisab.com']);
  });

  it('fails fast and lists every problem without echoing values', () => {
    const run = () =>
      parseEnv({ DATABASE_URL: 'mysql://secret@x', PORT: 'abc', CORS_ORIGINS: 'not a url' });
    expect(run).toThrow(/DATABASE_URL/);
    expect(run).toThrow(/PORT/);
    expect(run).toThrow(/CORS_ORIGINS/);
    expect(run).not.toThrow(/secret/);
  });
});
