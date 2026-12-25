import { createHash, randomBytes } from 'node:crypto';
import { expect } from 'vitest';
import { ORIGIN, type Harness } from './helpers.js';

/*
 * A fake AI application for AI Connect tests (P6-02, P6-03): its Client ID Metadata Document
 * comes from a fake fetcher (production uses Better Auth's SSRF-safe one), and it runs the
 * OAuth authorization-code flow with PKCE against the real app.
 */

export const CLIENT_ID = 'https://client.example.test/oauth/client.json';
export const REDIRECT_URI = 'https://client.example.test/callback';
export const ISSUER = `${ORIGIN}/api/auth`;
export const RESOURCE = 'http://localhost:4000/mcp';

export const fakeCimd = (input: Request | string | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url !== CLIENT_ID) return Promise.resolve(new Response('not found', { status: 404 }));
  return Promise.resolve(
    Response.json({
      client_id: CLIENT_ID,
      client_name: 'Test Client',
      client_uri: 'https://client.example.test',
      redirect_uris: [REDIRECT_URI],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  );
};

export const verifier = randomBytes(32).toString('base64url');
export const challenge = createHash('sha256').update(verifier).digest('base64url');

type User = { cookie: string; workspaceId: string };

export const setAiConnect = (h: Harness, u: User, enabled: boolean) =>
  h.http
    .put(`/v1/workspaces/${u.workspaceId}/features/ai-connect`)
    .set('Cookie', u.cookie)
    .set('Origin', ORIGIN)
    .send({ enabled })
    .expect(200);

/** authorize → consent (approve `granted`) → code → tokens. */
export async function connectAi(
  h: Harness,
  u: User,
  requested: string,
  granted: string[],
  {
    resource = true,
    clientAssertion,
    clientId = CLIENT_ID,
    redirectUri = REDIRECT_URI,
  }: {
    resource?: boolean;
    clientAssertion?: () => string;
    clientId?: string;
    redirectUri?: string;
  } = {},
) {
  const { code, grantId } = await approveAiCode(
    h,
    u,
    requested,
    granted,
    clientId,
    redirectUri,
    resource,
  );
  const token = await h.http
    .post('/api/auth/oauth2/token')
    .type('form')
    .send({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
      ...(clientAssertion && {
        client_assertion: clientAssertion(),
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      }),
      ...(resource && { resource: RESOURCE }),
    });
  expect(token.status).toBe(200);
  return {
    accessToken: token.body.access_token as string,
    /** Only when `offline_access` was requested. */
    refreshToken: token.body.refresh_token as string | undefined,
    grantId,
  };
}

export async function approveAiCode(
  h: Harness,
  u: User,
  requested: string,
  granted: string[],
  clientId: string,
  redirectUri: string,
  resource = true,
) {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: requested,
    state: 'xyz',
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  if (resource) q.set('resource', RESOURCE);
  const res = await h.http.get(`/api/auth/oauth2/authorize?${q}`).set('Cookie', u.cookie);
  const target = res.status === 302 ? (res.headers.location as string) : res.body.url;
  const consentAt = new URL(target, ORIGIN);
  expect(consentAt.pathname).toBe('/connect/consent');
  const approved = await h.http
    .post(`/v1/workspaces/${u.workspaceId}/ai-connect/consent/approve`)
    .set('Cookie', u.cookie)
    .set('Origin', ORIGIN)
    .send({ oauthQuery: consentAt.search.slice(1), scopes: granted })
    .expect(200);
  const code = new URL(approved.body.redirectUrl).searchParams.get('code')!;
  return { code, grantId: approved.body.grantId as string };
}
