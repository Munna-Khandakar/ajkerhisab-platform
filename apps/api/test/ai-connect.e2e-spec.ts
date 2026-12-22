import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiScopes } from '@ajkerhisab/contracts';
import {
  aiGrants,
  and,
  auditEvents,
  eq,
  oauthConsents,
  oauthRefreshTokens,
  sql,
} from '@ajkerhisab/db';
import { AiConnectService } from '../src/modules/ai-connect/ai-connect.service.js';
import { CIMD_FETCH } from '../src/modules/auth/auth.tokens.js';
import { bootWith, onboardedUser, ORIGIN, shutdown, signIn, type Harness } from './helpers.js';

/*
 * P6-02: AI Connect authorization (ADR-0010). The whole OAuth journey an AI application takes,
 * against the real app and database: discovery, sign-in, consent, tokens, refresh, and the
 * grant check every MCP request goes through. Client metadata documents come from a fake
 * fetcher (production uses Better Auth's SSRF-safe one).
 */

const CLIENT_ID = 'https://client.example.test/oauth/client.json';
const REDIRECT_URI = 'https://client.example.test/callback';
const ISSUER = `${ORIGIN}/api/auth`;
const RESOURCE = 'http://localhost:4000/mcp';

const fakeCimd = (input: Request | string | URL) => {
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

const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256').update(verifier).digest('base64url');

type User = { cookie: string; workspaceId: string };

describe('AI Connect authorization (P6-02)', () => {
  let h: Harness;
  let ai: AiConnectService;

  beforeAll(async () => {
    h = await bootWith([{ provide: CIMD_FETCH, useValue: fakeCimd }]);
    ai = h.app.get(AiConnectService);
  });
  afterAll(() => shutdown(h));

  const setAiConnect = (u: User, enabled: boolean) =>
    h.http
      .put(`/v1/workspaces/${u.workspaceId}/features/ai-connect`)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send({ enabled })
      .expect(200);

  const authorizeQuery = (scope: string, withResource = true) => {
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope,
      state: 'xyz',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    if (withResource) q.set('resource', RESOURCE);
    return q;
  };

  /** Start an authorization; returns where the browser is sent next. */
  async function authorize(cookie: string | null, scope: string, withResource = true) {
    const req = h.http.get(`/api/auth/oauth2/authorize?${authorizeQuery(scope, withResource)}`);
    if (cookie) req.set('Cookie', cookie);
    const res = await req;
    const target =
      res.status === 302 ? (res.headers.location as string) : (res.body as { url: string }).url;
    expect(target, `authorize answered ${res.status}`).toBeTruthy();
    return new URL(target, ORIGIN);
  }

  const approve = (u: User, oauthQuery: string, scopes: string[], workspaceId = u.workspaceId) =>
    h.http
      .post(`/v1/workspaces/${workspaceId}/ai-connect/consent/approve`)
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send({ oauthQuery, scopes });

  async function exchange(code: string, withResource = true) {
    const res = await h.http
      .post('/api/auth/oauth2/token')
      .type('form')
      .send({
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: verifier,
        ...(withResource ? { resource: RESOURCE } : {}),
      });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as { access_token: string; refresh_token?: string; scope: string };
  }

  const refresh = (refreshToken: string) =>
    h.http.post('/api/auth/oauth2/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: CLIENT_ID,
      resource: RESOURCE,
    });

  /** The full journey: authorize → consent (approve `granted`) → code → tokens. */
  async function connect(u: User, requested: string, granted: string[]) {
    const consentAt = await authorize(u.cookie, requested);
    expect(consentAt.pathname).toBe('/connect/consent');
    const approved = await approve(u, consentAt.search.slice(1), granted).expect(200);
    const back = new URL(approved.body.redirectUrl);
    expect(back.origin + back.pathname).toBe(REDIRECT_URI);
    expect(back.searchParams.get('state')).toBe('xyz');
    expect(back.searchParams.get('iss')).toBe(ISSUER);
    const tokens = await exchange(back.searchParams.get('code')!);
    return { ...tokens, grantId: approved.body.grantId as string };
  }

  async function readyUser(): Promise<User> {
    const u = await onboardedUser(h);
    await setAiConnect(u, true);
    return u;
  }

  const grantsOf = (workspaceId: string) =>
    h.database.db.select().from(aiGrants).where(eq(aiGrants.workspaceId, workspaceId));
  const claimsOf = (jwt: string) =>
    JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString()) as Record<string, unknown>;

  it('publishes authorization-server metadata for AI applications', async () => {
    const res = await h.http.get('/.well-known/oauth-authorization-server/api/auth').expect(200);
    expect(res.body.issuer).toBe(ISSUER);
    expect(res.body.code_challenge_methods_supported).toEqual(['S256']);
    expect(res.body.client_id_metadata_document_supported).toBe(true);
    expect(res.body.token_endpoint_auth_methods_supported).toContain('none');
    expect(res.body.authorization_response_iss_parameter_supported).toBe(true);
    // No machine-to-machine grant and no dynamic registration.
    expect(res.body.grant_types_supported).toEqual(['authorization_code', 'refresh_token']);
    expect(res.body.registration_endpoint).toBeUndefined();
    expect(res.body.scopes_supported).toEqual(expect.arrayContaining([...aiScopes]));
  });

  it('sends a signed-out browser to sign in, and signing in grants nothing', async () => {
    const at = await authorize(null, 'accounts:read');
    expect(at.origin + at.pathname).toBe(`${ORIGIN}/sign-in`);
    expect(at.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(at.searchParams.get('sig')).toBeTruthy();
    const u = await onboardedUser(h);
    expect(await grantsOf(u.workspaceId)).toHaveLength(0);
  });

  it('shows the consent context and needs AI Connect on to approve; deny always works', async () => {
    const u = await onboardedUser(h);
    const consentAt = await authorize(u.cookie, 'accounts:read bills:read offline_access');
    expect(consentAt.pathname).toBe('/connect/consent');

    const ctx = await h.http
      .get('/v1/ai-connect/consent')
      .query({ client_id: CLIENT_ID, scope: consentAt.searchParams.get('scope') })
      .set('Cookie', u.cookie)
      .expect(200);
    expect(ctx.body).toEqual({
      client: {
        id: CLIENT_ID,
        name: 'Test Client',
        uri: 'https://client.example.test',
        redirectHosts: ['client.example.test'],
        verified: false,
      },
      requestedScopes: ['accounts:read', 'bills:read'],
      workspace: { id: u.workspaceId, name: 'My Personal Workspace' },
      aiConnectEnabled: false,
      currentScopes: null,
    });

    await approve(u, consentAt.search.slice(1), ['accounts:read']).expect(403);
    expect(await grantsOf(u.workspaceId)).toHaveLength(0);

    const denied = await h.http
      .post('/v1/ai-connect/consent/deny')
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .send({ oauthQuery: consentAt.search.slice(1) })
      .expect(200);
    const back = new URL(denied.body.redirectUrl);
    expect(back.origin + back.pathname).toBe(REDIRECT_URI);
    expect(back.searchParams.get('error')).toBe('access_denied');
    expect(back.searchParams.get('state')).toBe('xyz');
    const [audit] = await h.database.db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, u.workspaceId),
          eq(auditEvents.action, 'ai_consent.denied'),
        ),
      );
    expect(audit?.metadata).toEqual({ clientId: CLIENT_ID });
  });

  it('approves narrowed scopes; the token is short-lived, bound to /mcp and grant-checked', async () => {
    const u = await readyUser();
    const t = await connect(u, 'accounts:read transactions:read offline_access', ['accounts:read']);
    const claims = claimsOf(t.access_token);
    expect(claims.aud).toBe(RESOURCE);
    expect(claims.iss).toBe(ISSUER);
    expect(Number(claims.exp) - Number(claims.iat)).toBe(15 * 60);
    expect(t.scope.split(' ').sort()).toEqual(['accounts:read', 'offline_access']);
    expect(t.refresh_token).toBeTruthy();

    const access = await ai.verifyAccessToken(t.access_token);
    expect(access).toMatchObject({
      grantId: t.grantId,
      workspaceId: u.workspaceId,
      clientId: CLIENT_ID,
      scopes: ['accounts:read'],
    });

    const [grant] = await grantsOf(u.workspaceId);
    expect(grant).toMatchObject({
      status: 'authorized',
      scopes: ['accounts:read'],
      clientName: 'Test Client',
      lastUsedAt: null,
    });
    const days = (grant!.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89.9);
    const [created] = await h.database.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.targetId, grant!.id), eq(auditEvents.action, 'ai_grant.created')));
    expect(created?.metadata).toEqual({ clientId: CLIENT_ID, scopes: ['accounts:read'] });

    await ai.recordUse(grant!.id);
    const [used] = await grantsOf(u.workspaceId);
    expect(used!.lastUsedAt).not.toBeNull();
  });

  it('refuses approvals the user cannot make', async () => {
    const u = await readyUser();
    const other = await readyUser();
    const consentAt = await authorize(u.cookie, 'accounts:read');
    const q = consentAt.search.slice(1);

    const notRequested = await approve(u, q, ['bills:read']).expect(400);
    expect(notRequested.body.code).toBe('scope_not_requested');
    await approve(u, q, []).expect(400);
    await approve(u, q, ['accounts:read', 'accounts:read']).expect(400);
    const tampered = await approve(u, q.replace('accounts%3Aread', 'bills%3Aread'), [
      'bills:read',
    ]).expect(400);
    expect(tampered.body.code).toBe('invalid_consent_request');
    // Cross-workspace: nobody approves into someone else's workspace.
    expect((await approve(other, q, ['accounts:read'], u.workspaceId)).status).toBeOneOf([
      403, 404,
    ]);
    expect(await grantsOf(u.workspaceId)).toHaveLength(0);
  });

  it('rejects tokens that are not ours to accept', async () => {
    expect(await ai.verifyAccessToken('not-a-token')).toBeNull();
    const u = await readyUser();
    // Issued without the MCP resource: not audience-bound to /mcp.
    const consentAt = await authorize(u.cookie, 'accounts:read', false);
    const approved = await approve(u, consentAt.search.slice(1), ['accounts:read']).expect(200);
    const code = new URL(approved.body.redirectUrl).searchParams.get('code')!;
    const t = await exchange(code, false);
    expect(await ai.verifyAccessToken(t.access_token)).toBeNull();
  });

  it('remembers consent within the grant, and asking for more updates the same grant', async () => {
    const u = await readyUser();
    const first = await connect(u, 'accounts:read offline_access', ['accounts:read']);
    const again = await authorize(u.cookie, 'accounts:read offline_access');
    expect(again.origin + again.pathname).toBe(REDIRECT_URI);

    const more = await connect(u, 'accounts:read budgets:read offline_access', [
      'accounts:read',
      'budgets:read',
    ]);
    expect(more.grantId).toBe(first.grantId);
    const grants = await grantsOf(u.workspaceId);
    expect(grants).toHaveLength(1);
    expect(grants[0]!.scopes).toEqual(['accounts:read', 'budgets:read']);
    const updates = await h.database.db
      .select()
      .from(auditEvents)
      .where(
        and(eq(auditEvents.targetId, first.grantId), eq(auditEvents.action, 'ai_grant.updated')),
      );
    expect(updates).toHaveLength(1);
  });

  it('keeps AI access after the user signs out', async () => {
    const u = await readyUser();
    const t = await connect(u, 'accounts:read offline_access', ['accounts:read']);
    await h.http
      .post('/api/auth/sign-out')
      .set('Cookie', u.cookie)
      .set('Origin', ORIGIN)
      .expect(200);
    expect(await ai.verifyAccessToken(t.access_token)).not.toBeNull();
    const next = await refresh(t.refresh_token!);
    expect(next.status, JSON.stringify(next.body)).toBe(200);
    expect(await ai.verifyAccessToken(next.body.access_token)).not.toBeNull();
  });

  it('turning AI Connect off disconnects applications at once', async () => {
    const u = await readyUser();
    const t = await connect(u, 'accounts:read offline_access', ['accounts:read']);
    await setAiConnect(u, false);

    const [grant] = await grantsOf(u.workspaceId);
    expect(grant).toMatchObject({ status: 'revoked', endReason: 'feature_disabled' });
    expect(await ai.verifyAccessToken(t.access_token)).toBeNull();
    expect((await refresh(t.refresh_token!)).status).toBe(400);
    const consents = await h.database.db
      .select()
      .from(oauthConsents)
      .where(eq(oauthConsents.referenceId, u.workspaceId));
    expect(consents).toHaveLength(0);
    const [revoked] = await h.database.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.targetId, grant!.id), eq(auditEvents.action, 'ai_grant.revoked')));
    expect(revoked?.metadata).toEqual({ clientId: CLIENT_ID, reason: 'feature_disabled' });

    // Back on: the application must ask again.
    await setAiConnect(u, true);
    expect((await authorize(u.cookie, 'accounts:read')).pathname).toBe('/connect/consent');
  });

  it('expires an idle grant; the consent screen comes back', async () => {
    const u = await readyUser();
    const t = await connect(u, 'accounts:read offline_access', ['accounts:read']);
    const past = sql`now() - interval '1 minute'`;
    await h.database.db
      .update(aiGrants)
      .set({ expiresAt: past })
      .where(eq(aiGrants.workspaceId, u.workspaceId));
    expect(await ai.verifyAccessToken(t.access_token)).toBeNull();
    const [grant] = await grantsOf(u.workspaceId);
    expect(grant).toMatchObject({ status: 'expired', endReason: 'idle' });
    const live = await h.database.db
      .select()
      .from(oauthRefreshTokens)
      .where(
        and(
          eq(oauthRefreshTokens.referenceId, u.workspaceId),
          sql`${oauthRefreshTokens.revoked} is null`,
        ),
      );
    expect(live).toHaveLength(0);
    expect((await authorize(u.cookie, 'accounts:read')).pathname).toBe('/connect/consent');

    // Expired without any MCP call in between: authorization expires it first.
    await connect(u, 'accounts:read', ['accounts:read']);
    await h.database.db
      .update(aiGrants)
      .set({ expiresAt: past })
      .where(and(eq(aiGrants.workspaceId, u.workspaceId), eq(aiGrants.status, 'authorized')));
    expect((await authorize(u.cookie, 'accounts:read')).pathname).toBe('/connect/consent');
  });

  it('keeps Better Auth endpoints that bypass the grant record closed', async () => {
    const { cookie } = await signIn(h);
    for (const [method, path] of [
      ['post', '/api/auth/oauth2/consent'],
      ['post', '/api/auth/oauth2/continue'],
      ['post', '/api/auth/oauth2/update-consent'],
      ['get', '/api/auth/oauth2/get-consents'],
      ['post', '/api/auth/oauth2/create-client'],
      ['get', '/api/auth/oauth2/get-clients'],
      ['post', '/api/auth/oauth2/register'],
      ['get', '/api/auth/oauth2/userinfo'],
      ['get', '/api/auth/token'],
    ] as const) {
      const res = await h.http[method](path).set('Cookie', cookie).set('Origin', ORIGIN).send({});
      expect(res.status, `${method} ${path}`).toBe(404);
    }
  });
});
