import { redact, redactRecord } from './redact.js';

describe('redact', () => {
  it('removes credentials, tokens, notes and network identifiers at any depth', () => {
    const out = redactRecord({
      provider: 'google',
      accessToken: 'ya29.secret',
      nested: { password: 'p', refresh_token: 'r', ok: 1, note: 'rent for Mirpur flat' },
      ipAddress: '203.0.113.7',
      userAgent: 'Mozilla',
    });
    expect(out).toEqual({
      provider: 'google',
      accessToken: '[redacted]',
      nested: { password: '[redacted]', refresh_token: '[redacted]', ok: 1, note: '[redacted]' },
      ipAddress: '[redacted]',
      userAgent: '[redacted]',
    });
    expect(JSON.stringify(out)).not.toMatch(/ya29|Mirpur|203\.0/);
  });

  it('bounds size and serializes non-JSON values', () => {
    expect((redact('x'.repeat(500)) as string).length).toBe(201);
    expect(redact(10n)).toBe('10');
    expect(redact({ a: { b: { c: { d: { e: 1 } } } } })).toEqual({
      a: { b: { c: { d: '[truncated]' } } },
    });
    expect(redact(() => 1)).toBeUndefined();
  });
});
