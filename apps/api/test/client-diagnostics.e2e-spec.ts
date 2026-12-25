import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { CIMD_FETCH } from '../src/modules/auth/auth.tokens.js';
import { CLIENT_ID, REDIRECT_URI, verifier, connectAi, ISSUER, setAiConnect } from './ai-client.js';
import { bootWith, shutdown, onboardedUser } from './helpers.js';

const signedClient = () =>
  Response.json({
    client_id: CLIENT_ID,
    client_name: 'Test Client',
    redirect_uris: [REDIRECT_URI],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
    jwks_uri: 'https://client.example.test/oauth/jwks.json',
  });

it('distinguishes a missing signed assertion from a malformed one without disclosing either request', async () => {
  const h = await bootWith([{ provide: CIMD_FETCH, useValue: signedClient }]);
  const warn = vi.spyOn(Logger.prototype, 'warn');
  try {
    for (const assertion of [false, true]) {
      const response = await h.http
        .post('/api/auth/oauth2/token')
        .type('form')
        .send({
          client_id: CLIENT_ID,
          grant_type: 'authorization_code',
          code: 'test-only-code',
          code_verifier: verifier,
          ...(assertion && {
            client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
            client_assertion: 'test-only-assertion',
          }),
        })
        .expect(400);
      expect(response.body.error).toBe('invalid_client');
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'invalid_client',
          assertionPresent: assertion,
          clientReason: assertion ? 'malformed_assertion' : 'signed_client_received_none',
        }),
      );
    }
    expect(JSON.stringify(warn.mock.calls)).not.toContain('test-only-');
  } finally {
    warn.mockRestore();
    await shutdown(h);
  }
});

it('exchanges a PKCE authorization code with a signed CIMD client and remote public keys', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwks = {
    keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256', use: 'sig' }],
  };
  const fetchMetadata = (input: Request | string | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === CLIENT_ID) return signedClient();
    if (url === 'https://client.example.test/oauth/jwks.json') return Response.json(jwks);
    return new Response(null, { status: 404 });
  };
  const h = await bootWith([{ provide: CIMD_FETCH, useValue: fetchMetadata }]);
  try {
    const user = await onboardedUser(h);
    await setAiConnect(h, user, true);
    const clientAssertion = () => {
      const now = Math.floor(Date.now() / 1000);
      const data = [
        { alg: 'RS256', kid: 'test', typ: 'JWT' },
        { iss: CLIENT_ID, sub: CLIENT_ID, aud: ISSUER, iat: now, exp: now + 60, jti: randomUUID() },
      ]
        .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'))
        .join('.');
      return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
    };
    const result = await connectAi(h, user, 'accounts:read offline_access', ['accounts:read'], {
      clientAssertion,
    });
    expect(Boolean(result.accessToken && result.refreshToken)).toBe(true);
  } finally {
    await shutdown(h);
  }
});
