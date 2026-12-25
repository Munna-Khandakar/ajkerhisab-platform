import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { and, eq, isNotNull, oauthClients, oauthRefreshTokens } from '@ajkerhisab/db';
import { CIMD_FETCH } from '../src/modules/auth/auth.tokens.js';
import { approveAiCode, verifier, connectAi, ISSUER, RESOURCE, setAiConnect } from './ai-client.js';
import { bootWith, onboardedUser, shutdown } from './helpers.js';

const clientId = 'https://chatgpt.com/oauth/client.json';
const redirectUri = 'https://chatgpt.com/connector_platform_oauth_redirect';
const jwksUri = 'https://chatgpt.com/oauth/jwks.json';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const assertionType = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer';
function assertion() {
  const now = Math.floor(Date.now() / 1000);
  const data = [
    { alg: 'RS256', kid: 'test', typ: 'JWT' },
    { iss: clientId, sub: clientId, aud: ISSUER, iat: now, exp: now + 60, jti: randomUUID() },
  ]
    .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'))
    .join('.');
  return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
}
const fetchMetadata = (input: Request | string | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === jwksUri)
    return Response.json({
      keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test', alg: 'RS256', use: 'sig' }],
    });
  if (url !== clientId) return new Response(null, { status: 404 });
  return Response.json({
    client_id: clientId,
    client_name: 'ChatGPT',
    redirect_uris: [redirectUri],
    grant_types: [
      'authorization_code',
      'refresh_token',
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    ],
    response_types: ['code'],
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
    jwks_uri: jwksUri,
  });
};
it('isolates concurrent public PKCE and signed ChatGPT exchanges and their refresh token families', async () => {
  const h = await bootWith([{ provide: CIMD_FETCH, useValue: fetchMetadata }]);
  try {
    const exchange = async (signed: boolean) => {
      const user = await onboardedUser(h);
      await setAiConnect(h, user, true);
      const grant = await connectAi(h, user, 'accounts:read offline_access', ['accounts:read'], {
        clientId,
        redirectUri,
        ...(signed && { clientAssertion: assertion }),
      });
      return { ...grant, workspaceId: user.workspaceId };
    };
    const [pub, signed] = await Promise.all([exchange(false), exchange(true)]);
    const refresh = (token: string, jwt?: string) =>
      h.http
        .post('/api/auth/oauth2/token')
        .type('form')
        .send({
          client_id: clientId,
          grant_type: 'refresh_token',
          refresh_token: token,
          resource: RESOURCE,
          ...(jwt !== undefined && { client_assertion_type: assertionType, client_assertion: jwt }),
        });
    const [registration] = await h.database.db
      .select({ method: oauthClients.tokenEndpointAuthMethod })
      .from(oauthClients)
      .where(eq(oauthClients.clientId, clientId));
    expect(registration?.method).toBe('private_key_jwt');
    await refresh(signed.refreshToken!).expect(400);
    await refresh('oa_pkce_' + signed.refreshToken!).expect(400);
    await refresh(signed.refreshToken!, assertion()).expect(200);
    await refresh(pub.refreshToken!, 'invalid').expect(400);
    const next = await refresh(pub.refreshToken!).expect(200);
    // Better Auth replays the same rotation result during its 30-second retry interval.
    const retry = await refresh(pub.refreshToken!).expect(200);
    expect(retry.body.refresh_token === next.body.refresh_token).toBe(true);
    await refresh(next.body.refresh_token).expect(200);
    await h.database.db
      .update(oauthRefreshTokens)
      .set({ rotationReplayExpiresAt: new Date(Date.now() - 1000) })
      .where(
        and(
          eq(oauthRefreshTokens.referenceId, pub.workspaceId),
          isNotNull(oauthRefreshTokens.rotatedAt),
        ),
      );
    await refresh(pub.refreshToken!).expect(400);
  } finally {
    await shutdown(h);
  }
});

it('requires the correct verifier and redirect, accepts a code once and honors disconnection', async () => {
  const h = await bootWith([{ provide: CIMD_FETCH, useValue: fetchMetadata }]);
  try {
    const user = await onboardedUser(h);
    await setAiConnect(h, user, true);
    const { code } = await approveAiCode(
      h,
      user,
      'accounts:read offline_access',
      ['accounts:read'],
      clientId,
      redirectUri,
    );
    const exchange = (changes: Record<string, string | undefined>) =>
      h.http
        .post('/api/auth/oauth2/token')
        .type('form')
        .send({
          grant_type: 'authorization_code',
          client_id: clientId,
          redirect_uri: redirectUri,
          resource: RESOURCE,
          code,
          code_verifier: verifier,
          ...changes,
        });
    await exchange({ code_verifier: undefined }).expect(400);
    await exchange({ code_verifier: 'x'.repeat(64) }).expect(400);
    await exchange({ redirect_uri: 'https://example.test/callback' }).expect(400);
    await exchange({ client_assertion_type: assertionType, client_assertion: 'invalid' }).expect(
      400,
    );
    const token = await exchange({}).expect(200);
    await setAiConnect(h, user, false);
    await h.http
      .post('/api/auth/oauth2/token')
      .type('form')
      .send({
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: token.body.refresh_token,
        resource: RESOURCE,
      })
      .expect(400);
    await exchange({}).expect(400);
  } finally {
    await shutdown(h);
  }
});
