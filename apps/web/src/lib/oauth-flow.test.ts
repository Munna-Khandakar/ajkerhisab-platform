import { describe, expect, it } from 'vitest';
import { isOAuthHandoff, resumeAuthorizationUrl } from './oauth-flow';

const signed = new URLSearchParams({
  response_type: 'code',
  client_id: 'https://claude.ai/oauth/claude-code-client-metadata',
  redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
  scope: 'accounts:read offline_access',
  state: 'abc',
  code_challenge: 'x'.repeat(43),
  code_challenge_method: 'S256',
  resource: 'https://api.ajkerhisab.com/mcp',
  exp: '1767000000',
  ba_iat: '1767000000000',
  sig: 'signature',
});
signed.append('ba_param', 'client_id');
signed.append('ba_param', 'scope');

describe('AI Connect sign-in hand-off', () => {
  it('recognises a signed authorization request', () => {
    expect(isOAuthHandoff(signed)).toBe(true);
    expect(isOAuthHandoff(new URLSearchParams({ error: 'expired' }))).toBe(false);
    expect(isOAuthHandoff(new URLSearchParams({ client_id: 'x', response_type: 'code' }))).toBe(
      false,
    );
  });

  it('resumes the original request at the authorization endpoint, without the signature', () => {
    const url = new URL(resumeAuthorizationUrl(signed)!, 'https://app.ajkerhisab.com');
    expect(url.origin + url.pathname).toBe('https://app.ajkerhisab.com/api/auth/oauth2/authorize');
    for (const key of ['sig', 'exp', 'ba_iat', 'ba_param', 'ba_pl']) {
      expect(url.searchParams.has(key)).toBe(false);
    }
    expect(url.searchParams.get('client_id')).toBe(signed.get('client_id'));
    expect(url.searchParams.get('resource')).toBe('https://api.ajkerhisab.com/mcp');
    expect(url.searchParams.get('scope')).toBe('accounts:read offline_access');
  });

  it('never builds a URL from an ordinary sign-in query', () => {
    expect(resumeAuthorizationUrl(new URLSearchParams({ error: 'INVALID_TOKEN' }))).toBeNull();
  });
});
