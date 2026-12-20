import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { serverEnv } = await import('./env');

describe('serverEnv', () => {
  it('defaults the internal API URL for local development', () => {
    expect(serverEnv({}).API_INTERNAL_URL).toBe('http://127.0.0.1:4000');
  });
  it('rejects invalid URLs', () => {
    expect(() => serverEnv({ API_INTERNAL_URL: 'not-a-url' })).toThrow(/API_INTERNAL_URL/);
  });
});
