/**
 * P6-01 spike: does the chosen stack compose end to end?
 *
 * - Authorization server: Better Auth 1.7 `mcp()` (on `@better-auth/oauth-provider`) + `cimd()`, with
 *   the JWT plugin, so access tokens are JWTs audience-bound to the MCP resource (RFC 8707).
 * - Resource server: `@nestjs/mcp` (on the official SDK v2, `@modelcontextprotocol/server`) with a token
 *   verifier of ours, per-tool scopes and protected resource metadata (RFC 9728).
 * - Client: the official SDK v2 client, driving the same steps a hosted client (Claude, ChatGPT) does.
 *
 * Throwaway: an in-memory Better Auth database and a fake tool, no AjkerHisab domain code, no migration.
 * The real CIMD network fetch is replaced by a canned document (hosted clients are on the public
 * internet; this runs on loopback). Run: `pnpm exec vitest run -c spikes/vitest.config.ts`.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import { Injectable, Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { McpModule, Tool, type McpContext } from '@nestjs/mcp';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { toNodeHandler } from 'better-auth/node';
import { verifyBearerToken } from 'better-auth/oauth2';
import { jwt } from 'better-auth/plugins';
import { cimd } from '@better-auth/cimd';
import { mcp } from '@better-auth/mcp';
import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider';
import * as z from 'zod';

const CLIENT_ID = 'https://client.example.test/oauth/client.json';
const REDIRECT_URI = 'https://client.example.test/callback';
const SCOPES = ['accounts:read', 'transactions:read'];

@Injectable()
class SpikeTools {
  @Tool({
    description: 'List accounts (spike: fake data).',
    scopes: ['accounts:read'],
    annotations: { readOnlyHint: true },
  })
  list_accounts(_args: unknown, ctx: McpContext) {
    return {
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({ accounts: [{ name: 'Cash', balance: '100000' }] }),
        },
      ],
      structuredContent: {
        clientId: ctx.authInfo?.clientId ?? null,
        scopes: ctx.authInfo?.scopes ?? [],
      },
    };
  }

  @Tool({
    description: 'List transactions (spike: fake data).',
    scopes: ['transactions:read'],
    inputSchema: z.object({ limit: z.number().int().min(1).max(50).default(10) }),
    annotations: { readOnlyHint: true },
  })
  list_transactions({ limit }: { limit: number }) {
    return { content: [{ type: 'text' as const, text: `up to ${limit}` }] };
  }
}

interface Stack {
  app: INestApplication;
  base: string;
  resource: string;
  issuer: string;
  cimdFetches: string[];
}

async function boot(): Promise<Stack> {
  // Listen first to learn the port, then configure everything from it.
  const port = await new Promise<number>((resolve) => {
    const probe = createServer();
    probe.listen(0, '127.0.0.1', () => {
      const p = (probe.address() as AddressInfo).port;
      probe.close(() => resolve(p));
    });
  });
  const base = `http://127.0.0.1:${port}`;
  const resource = `${base}/mcp`;
  const cimdFetches: string[] = [];
  const memory: Record<string, unknown[]> = {};

  const auth = betterAuth({
    baseURL: base,
    basePath: '/api/auth',
    secret: randomBytes(32).toString('hex'),
    database: memoryAdapter(memory),
    rateLimit: { enabled: false },
    emailAndPassword: { enabled: true },
    trustedOrigins: [base],
    disabledPaths: ['/token'],
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      // offline_access lets clients refresh; the spec keeps it out of the resource metadata.
      mcp({
        loginPage: '/sign-in',
        consentPage: '/connect/consent',
        resource,
        scopes: [...SCOPES, 'offline_access'],
      }),
      cimd({
        metadataProfile: 'mcp-2026-07-28',
        // Stands in for the SSRF-safe network fetch (`@better-auth/cimd/node`).
        fetchClientMetadataResource: (input) => {
          const url = String(input instanceof Request ? input.url : input);
          cimdFetches.push(url);
          if (url !== CLIENT_ID) return new Response('not found', { status: 404 });
          return Response.json({
            client_id: CLIENT_ID,
            client_name: 'Spike Client',
            redirect_uris: [REDIRECT_URI],
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code'],
            token_endpoint_auth_method: 'none',
          });
        },
      }),
    ],
  });
  const ctx = await auth.$context;
  // Every table the plugins declare (user, session, jwks, oauthClient…), empty.
  for (const table of Object.keys((ctx as { tables: object }).tables)) memory[table] = [];
  const issuer = (ctx as { baseURL: string }).baseURL;

  @Module({
    imports: [
      McpModule.forRoot({
        name: 'ajkerhisab-spike',
        version: '0.0.0',
        http: { legacy: 'stateless', allowedHosts: ['127.0.0.1'] },
        auth: {
          resource,
          authorizationServers: [issuer],
          scopesSupported: SCOPES,
          resourceName: 'AjkerHisab (spike)',
          verifier: {
            async verifyAccessToken(token: string) {
              const payload = await verifyBearerToken(token, {
                verifyOptions: { audience: resource, issuer },
                jwksUrl: `${issuer}/jwks`,
              }).catch(() => null);
              if (!payload || typeof payload.exp !== 'number') return null;
              return {
                token,
                clientId: String(payload.azp ?? payload.client_id ?? ''),
                scopes: typeof payload.scope === 'string' ? payload.scope.split(' ') : [],
                expiresAt: payload.exp,
                resource: new URL(resource),
                extra: { userId: payload.sub },
              };
            },
          },
        },
      }),
    ],
    providers: [SpikeTools],
  })
  class SpikeModule {}

  const app = await NestFactory.create(SpikeModule, {
    logger: ['error', 'warn'],
    bodyParser: false,
  });
  const authHandler = toNodeHandler(auth);
  const metadata = oauthProviderAuthServerMetadata(auth);
  app.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url ?? '/';
    const path = url.split('?')[0]!;
    if (path.startsWith('/api/auth/')) return authHandler(req, res);
    // RFC 8414 well-known location for an issuer with a path.
    if (path === '/.well-known/oauth-authorization-server/api/auth') {
      const r = await metadata(new Request(`${base}${url}`));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(await r.text());
    }
    next();
  });
  await app.listen(port, '127.0.0.1');
  return { app, base, resource, issuer, cimdFetches };
}

const b64url = (b: Buffer) => b.toString('base64url');

describe('P6-01: Better Auth mcp() + @nestjs/mcp', () => {
  let s: Stack;
  let cookie = '';
  let accessToken = '';
  let refreshToken = '';
  const skippedConsent: string[] = [];
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash('sha256').update(verifier).digest());

  beforeAll(async () => {
    s = await boot();
  });
  afterAll(async () => {
    await s?.app.close();
  });

  const authorizeUrl = (scope: string, withResource = true) => {
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope,
      state: 'xyz',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    if (withResource) q.set('resource', s.resource);
    return `${s.issuer}/oauth2/authorize?${q}`;
  };

  /** Authorize → consent (narrowed) → token, as a signed-in user. */
  async function connect(requested: string, granted: string, withResource = true) {
    const authz = await fetch(authorizeUrl(requested, withResource), {
      headers: { cookie },
      redirect: 'manual',
    });
    // A browser navigation gets a 302; a script gets the same target as JSON ({ redirect, url }).
    const target =
      authz.status === 302
        ? authz.headers.get('location')!
        : ((await authz.json()) as { url: string }).url;
    const consentAt = new URL(target, s.base);
    let back = consentAt;
    // Better Auth remembers consent per user and client: covered scopes skip the consent page.
    if (consentAt.pathname === '/connect/consent') {
      const consent = await fetch(`${s.issuer}/oauth2/consent`, {
        method: 'POST',
        headers: { cookie, origin: s.base, 'content-type': 'application/json' },
        body: JSON.stringify({
          accept: true,
          scope: granted,
          oauth_query: consentAt.search.slice(1),
        }),
      });
      back = new URL(((await consent.json()) as { url: string }).url);
    } else {
      skippedConsent.push(requested);
    }
    expect(back.origin + back.pathname).toBe(REDIRECT_URI);
    expect(back.searchParams.get('state')).toBe('xyz');
    const token = await fetch(`${s.issuer}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: back.searchParams.get('code')!,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: verifier,
        ...(withResource ? { resource: s.resource } : {}),
      }),
    });
    return {
      iss: back.searchParams.get('iss'),
      token: (await token.json()) as Record<string, unknown>,
    };
  }

  const mcpClient = async (token: string) => {
    const client = new Client({ name: 'spike-client', version: '0.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(s.resource), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    return client;
  };

  it('1. challenges an anonymous MCP request with 401 and the resource metadata URL', async () => {
    const res = await fetch(s.resource, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    expect(res.status).toBe(401);
    const challengeHeader = res.headers.get('www-authenticate') ?? '';
    expect(challengeHeader).toMatch(/^Bearer /);
    expect(challengeHeader).toContain(
      `resource_metadata="${s.base}/.well-known/oauth-protected-resource/mcp"`,
    );
  });

  it('2. publishes protected resource metadata and authorization server metadata', async () => {
    const prm = (await (
      await fetch(`${s.base}/.well-known/oauth-protected-resource/mcp`)
    ).json()) as Record<string, unknown>;
    expect(prm.resource).toBe(s.resource);
    expect(prm.authorization_servers).toEqual([s.issuer]);
    expect(prm.scopes_supported).toEqual(SCOPES);

    const issuerPath = new URL(s.issuer).pathname;
    const as = (await (
      await fetch(`${s.base}/.well-known/oauth-authorization-server${issuerPath}`)
    ).json()) as Record<string, unknown>;
    expect(as.issuer).toBe(s.issuer);
    expect(as.code_challenge_methods_supported).toEqual(['S256']);
    expect(as.client_id_metadata_document_supported).toBe(true);
    expect(as.token_endpoint_auth_methods_supported).toContain('none');
    // DCR stays off (deprecated by MCP 2026-07-28; off by default in Better Auth).
    expect(as.registration_endpoint).toBeUndefined();
    console.warn('[spike] AS metadata:', JSON.stringify(as, null, 2));
  });

  it('3. signs a user in (normal session; login alone grants nothing)', async () => {
    const res = await fetch(`${s.base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: s.base },
      body: JSON.stringify({
        email: 'spike@example.test',
        password: 'spike-password-123',
        name: 'Spike',
      }),
    });
    expect(res.status).toBe(200);
    cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
    expect(cookie).toContain('session_token');
  });

  it('4. CIMD client, narrowed consent, PKCE code → audience-bound JWT', async () => {
    const { iss, token } = await connect(
      `${SCOPES.join(' ')} offline_access`,
      'accounts:read offline_access',
    );
    expect(s.cimdFetches).toContain(CLIENT_ID);
    expect(iss).toBe(s.issuer); // RFC 9207
    expect(token.token_type).toMatch(/bearer/i);
    expect(String(token.scope).split(' ').sort()).toEqual(['accounts:read', 'offline_access']);
    accessToken = String(token.access_token);
    refreshToken = String(token.refresh_token ?? '');
    expect(accessToken.split('.')).toHaveLength(3);
    const claims = JSON.parse(Buffer.from(accessToken.split('.')[1]!, 'base64url').toString());
    console.warn('[spike] access token claims:', JSON.stringify(claims));
    expect([claims.aud].flat()).toContain(s.resource);
    expect(refreshToken).not.toBe('');
  });

  it('5. calls a tool the grant covers; step-up 403 for one it does not', async () => {
    const client = await mcpClient(accessToken);
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(['list_accounts', 'list_transactions']);
    const ok = await client.callTool({ name: 'list_accounts', arguments: {} });
    expect(ok.isError).not.toBe(true);
    expect(ok.structuredContent).toMatchObject({ clientId: CLIENT_ID });
    await client.close();

    const res = await fetch(s.resource, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-11-25',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'list_transactions', arguments: {} },
      }),
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('www-authenticate')).toMatch(/insufficient_scope.*transactions:read/);
  });

  it('6. refuses a token issued without the MCP resource (wrong audience)', async () => {
    const { token } = await connect('accounts:read', 'accounts:read', false);
    expect(skippedConsent).toEqual(['accounts:read']);
    const res = await fetch(s.resource, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${String(token.access_token)}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} }),
    });
    expect(res.status).toBe(401);
  });

  it('7. rotates the refresh token', async () => {
    const res = await fetch(`${s.issuer}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: CLIENT_ID,
        resource: s.resource,
      }),
    });
    const body = (await res.json()) as Record<string, unknown>;
    expect(res.status).toBe(200);
    expect(body.refresh_token).toBeTruthy();
    expect(body.refresh_token).not.toBe(refreshToken);
    const client = await mcpClient(String(body.access_token));
    expect((await client.callTool({ name: 'list_accounts', arguments: {} })).isError).not.toBe(
      true,
    );
    await client.close();
  });
});
