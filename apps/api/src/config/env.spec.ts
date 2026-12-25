import { parseEnv } from './env.js';

const valid = {
  DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/db',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  SMTP_URL: 'smtp://127.0.0.1:1025',
};

describe('parseEnv', () => {
  it('applies safe defaults', () => {
    const env = parseEnv(valid);
    expect(env.PORT).toBe(4000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.OPENAPI_ENABLED).toBe(true);
    expect(env.GOOGLE_ENABLED).toBe(false);
    expect(env.REVIEWER_LOGIN_ENABLED).toBe(false);
    expect(env.TRUSTED_ORIGINS).toEqual(['http://localhost:3001']);
  });

  it('rejects whitespace in the public OpenAI domain challenge', () => {
    expect(parseEnv(valid).OPENAI_APPS_CHALLENGE).toBeUndefined();
    for (const value of [' first', 'first second', 'first\nsecond', 'first\n']) {
      expect(() => parseEnv({ ...valid, OPENAI_APPS_CHALLENGE: value })).toThrow(
        /OPENAI_APPS_CHALLENGE/,
      );
    }
  });

  it('disables OpenAPI by default in production and requires https', () => {
    const prod = parseEnv({
      ...valid,
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://app.ajkerhisab.com',
      API_PUBLIC_URL: 'https://api.ajkerhisab.com',
    });
    expect(prod.OPENAPI_ENABLED).toBe(false);
    expect(() => parseEnv({ ...valid, NODE_ENV: 'production' })).toThrow(
      /WEB_ORIGIN: must use https/,
    );
    // The MCP resource identifier must be https in production (ADR-0010).
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: 'production', WEB_ORIGIN: 'https://app.ajkerhisab.com' }),
    ).toThrow(/API_PUBLIC_URL: must use https/);
  });

  it('merges trusted origins without duplicates', () => {
    const env = parseEnv({
      ...valid,
      CORS_ORIGINS: 'http://localhost:3001, https://ajkerhisab.com/',
    });
    expect(env.TRUSTED_ORIGINS).toEqual(['http://localhost:3001', 'https://ajkerhisab.com']);
  });

  it('enables Google only when both credentials are present', () => {
    expect(
      parseEnv({ ...valid, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }).GOOGLE_ENABLED,
    ).toBe(true);
    expect(
      parseEnv({ ...valid, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' }).GOOGLE_ENABLED,
    ).toBe(false);
    expect(() => parseEnv({ ...valid, GOOGLE_CLIENT_ID: 'id' })).toThrow(/GOOGLE_CLIENT_SECRET/);
  });

  it('fails fast and lists every problem without echoing values', () => {
    const run = () =>
      parseEnv({
        DATABASE_URL: 'mysql://secret@x',
        PORT: 'abc',
        BETTER_AUTH_SECRET: 'short-secret',
        SMTP_URL: 'x',
      });
    expect(run).toThrow(/DATABASE_URL/);
    expect(run).toThrow(/PORT/);
    expect(run).toThrow(/BETTER_AUTH_SECRET/);
    expect(run).not.toThrow(/secret@x|short-secret/);
  });
});
