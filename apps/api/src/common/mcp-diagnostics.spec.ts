import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  mcpDiagnostics,
  noteOAuthError,
  noteTokenRequest,
  rejectBearer,
  rejectAccess,
} from './mcp-diagnostics.js';

const secret = 'private-value-never-logged';
function observe(
  path: string,
  statusCode: number,
  location?: string,
  finished = true,
  description = secret,
  run?: () => void,
) {
  const req = {
    path,
    method: 'POST',
    originalUrl: path + '?code=' + secret,
    headers: { authorization: 'Bearer ' + secret, cookie: secret },
    body: { note: secret },
  } as Request;
  const res = Object.assign(new EventEmitter(), {
    statusCode,
    writableFinished: finished,
    getHeader: () => location,
  });
  const next = vi.fn(
    run ?? (() => noteOAuthError({ body: { error: location, error_description: description } })),
  );
  mcpDiagnostics(req, res as unknown as Response, next);
  expect(next).toHaveBeenCalledOnce();
  return () => res.emit('close');
}

describe('MCP diagnostics', () => {
  const events: unknown[] = [];
  beforeEach(() => {
    events.length = 0;
    for (const level of ['log', 'warn'] as const)
      vi.spyOn(Logger.prototype, level).mockImplementation((event: unknown) => {
        events.push(event);
      });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    expect(JSON.stringify(events)).not.toContain(secret);
  });
  it('keeps overlapping token errors separate and drops unknown error strings', () => {
    const first = observe('/api/auth/oauth2/token', 400, 'invalid_grant');
    const second = observe('/api/auth/oauth2/token', 400, secret);
    second();
    first();
    expect(events).toMatchObject([{ outcome: 'request_rejected' }, { outcome: 'invalid_grant' }]);
  });
  it('classifies only exact allowlisted client failures without emitting descriptions', () => {
    const path = '/api/auth/oauth2/token';
    const reason = 'client registered for private_key_jwt cannot use none';
    observe(path, 400, 'invalid_client', true, reason)();
    observe(path, 400, 'invalid_client', true, reason + secret)();
    expect(events).toMatchObject([
      {
        outcome: 'invalid_client',
        clientReason: 'signed_client_received_none',
        assertionPresent: false,
      },
      { clientReason: 'other' },
    ]);
    expect(JSON.stringify(events)).not.toContain(reason);
  });
  it('classifies redirects without logging the target or query', () => {
    observe('/api/auth/oauth2/authorize', 302, 'https://example.org/?code=' + secret)();
    observe('/api/auth/oauth2/authorize', 302, '/callback?error=' + secret)();
    expect(events).toMatchObject([{ outcome: 'code_redirect' }, { outcome: 'redirect_error' }]);
  });
  it('logs MCP status and duration once, including aborted connections', () => {
    const close = observe('/mcp', 401);
    close();
    close();
    observe('/mcp', 200, undefined, false)();
    expect(events).toMatchObject([
      {
        path: '/mcp',
        status: 401,
        hasAuthorization: true,
        durationMs: expect.any(Number),
        outcome: 'unauthorized',
      },
      { status: null, outcome: 'disconnected' },
    ]);
  });
  it('records grant type and issuance without request or response contents', () => {
    const token = (grant: string) =>
      observe('/api/auth/oauth2/token', 200, undefined, true, secret, () => {
        noteTokenRequest(grant, secret);
        noteOAuthError({ access_token: secret, refresh_token: secret });
      });
    const close = token('refresh_token');
    token(secret)();
    close();
    expect(events).toMatchObject([
      { grantType: 'other' },
      { grantType: 'refresh_token', resourcePresent: true, refreshTokenIssued: true },
    ]);
  });

  it.each([
    ['ERR_JWT_CLAIM_VALIDATION_FAILED', 'aud', 'invalid_audience'],
    ['ERR_JWT_CLAIM_VALIDATION_FAILED', 'iss', 'invalid_issuer'],
    ['ERR_JWS_SIGNATURE_VERIFICATION_FAILED', secret, 'invalid_signature'],
    [secret, secret, 'verification_failed'],
  ])('classifies %s / %s without logging raw claims', async (code, claim, accessReason) => {
    let result: Promise<null> | undefined;
    const close = observe('/mcp', 401, undefined, true, secret, () => {
      result = rejectBearer(new Error('invalid access token'), async () => {
        await Promise.resolve();
        throw { code, claim, payload: secret };
      });
    });
    observe('/mcp', 401, undefined, true, secret, () => rejectAccess('no_active_grant'))();
    await expect(result).resolves.toBeNull();
    close();
    expect(events).toMatchObject([{ accessReason: 'no_active_grant' }, { accessReason }]);
  });

  it('keeps rejections final and skips extra checks for known expiry', async () => {
    const check = vi.fn(async () => secret);
    for (const reason of ['token expired', 'invalid access token']) {
      let result: Promise<null> | undefined;
      const close = observe('/mcp', 401, undefined, true, secret, () => {
        result = rejectBearer(new Error(reason), check);
      });
      await expect(result).resolves.toBeNull();
      close();
    }
    expect(check).toHaveBeenCalledOnce();
    expect(events).toMatchObject([
      { accessReason: 'token_expired' },
      { accessReason: 'verification_failed' },
    ]);
  });
  it('ignores unrelated routes', () => {
    observe('/api/auth/sign-in/email', 401)();
    observe('/mcp/other', 200)();
    expect(events).toHaveLength(0);
  });
});
