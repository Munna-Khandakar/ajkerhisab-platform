import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { mcpDiagnostics, noteOAuthError } from './mcp-diagnostics.js';

const secret = 'private-value-never-logged';
function observe(
  path: string,
  statusCode: number,
  location?: string,
  finished = true,
  description = secret,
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
  const next = vi.fn(() =>
    noteOAuthError({ body: { error: location, error_description: description } }),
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
  it('ignores unrelated routes', () => {
    observe('/api/auth/sign-in/email', 401)();
    observe('/mcp/other', 200)();
    expect(events).toHaveLength(0);
  });
});
