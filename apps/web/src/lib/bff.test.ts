import { describe, expect, it } from 'vitest';
import { clientIp, downstreamResponseHeaders, upstreamPath, upstreamRequestHeaders } from './bff';

describe('upstreamPath', () => {
  it('maps auth and v1 routes', () => {
    expect(upstreamPath(['auth', 'sign-in', 'magic-link'])).toBe('/api/auth/sign-in/magic-link');
    expect(upstreamPath(['v1', 'me'])).toBe('/v1/me');
    expect(upstreamPath(['v1', 'workspaces', 'a b'])).toBe('/v1/workspaces/a%20b');
  });

  it('refuses anything else, including traversal', () => {
    expect(upstreamPath(['health', 'ready'])).toBeNull();
    expect(upstreamPath(['v1'])).toBeNull();
    expect(upstreamPath(['docs', 'openapi.json'])).toBeNull();
    expect(upstreamPath(['v1', '..', 'health'])).toBeNull();
    expect(upstreamPath(['v1', 'a/b'])).toBeNull();
  });
});

describe('header handling', () => {
  it('forwards an allowlist and only the proxy-observed client IP', () => {
    const out = upstreamRequestHeaders(
      new Headers({
        cookie: 'ajkerhisab.session_token=abc',
        origin: 'http://localhost:3001',
        'idempotency-key': 'f3a1c2d4-0000-4000-8000-000000000001',
        host: 'evil.example',
        'x-forwarded-for': '6.6.6.6, 203.0.113.9',
        'x-internal-secret': 'nope',
      }),
    );
    expect(out.get('cookie')).toBe('ajkerhisab.session_token=abc');
    expect(out.get('origin')).toBe('http://localhost:3001');
    expect(out.get('idempotency-key')).toBe('f3a1c2d4-0000-4000-8000-000000000001');
    expect(out.get('host')).toBeNull();
    expect(out.get('x-internal-secret')).toBeNull();
    expect(out.get('x-forwarded-for')).toBe('203.0.113.9');
  });

  it('ignores malformed forwarded addresses', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '<script>' }))).toBeNull();
    expect(clientIp(new Headers())).toBeNull();
  });

  it('keeps every Set-Cookie and defaults to no-store', () => {
    const upstream = new Headers();
    upstream.append('set-cookie', 'a=1; Path=/; HttpOnly');
    upstream.append('set-cookie', 'b=2; Path=/; HttpOnly');
    upstream.set('content-encoding', 'gzip');
    upstream.set('content-type', 'application/json');
    const out = downstreamResponseHeaders(upstream);
    expect(out.getSetCookie()).toEqual(['a=1; Path=/; HttpOnly', 'b=2; Path=/; HttpOnly']);
    expect(out.get('content-encoding')).toBeNull();
    expect(out.get('cache-control')).toBe('private, no-store');
  });
});
