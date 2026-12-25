import { AsyncLocalStorage } from 'node:async_hooks';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('McpDiagnostics');
const paths = new Set(['/api/auth/oauth2/authorize', '/api/auth/oauth2/token', '/mcp']);
const errors = new Set([
  'invalid_request',
  'invalid_client',
  'invalid_grant',
  'invalid_scope',
  'invalid_target',
  'access_denied',
  'unauthorized_client',
  'unsupported_grant_type',
  'unsupported_response_type',
  'server_error',
  'temporarily_unavailable',
  'login_required',
  'consent_required',
]);
const context = new AsyncLocalStorage<{ error?: string }>();

// Better Auth may return an APIError or a plain OAuth error. Never retain raw fields.
export function noteOAuthError(result: unknown): void {
  const trace = context.getStore();
  if (!trace || !result || typeof result !== 'object') return;
  const body = 'body' in result ? result.body : result;
  if (
    body &&
    typeof body === 'object' &&
    'error' in body &&
    typeof body.error === 'string' &&
    errors.has(body.error)
  )
    trace.error = body.error;
}

function outcome(res: Response, hasAuthorization: boolean): string {
  const status = res.statusCode;
  if (status >= 500) return 'server_error';
  if (status === 429) return 'rate_limited';
  if (status === 401) return hasAuthorization ? 'unauthorized' : 'authentication_required';
  if (status === 403) return 'forbidden';
  if (status >= 400) return 'request_rejected';
  if (status >= 300) {
    const location = res.getHeader('location');
    if (typeof location === 'string') {
      const params = URL.parse(location, 'https://localhost')?.searchParams;
      const error = params?.get('error');
      if (error) return errors.has(error) ? error : 'redirect_error';
      if (params?.has('code')) return 'code_redirect';
    }
    return 'redirect';
  }
  return 'http_success';
}

/** Observe completion without consuming OAuth bodies or buffering MCP streams. */
export function mcpDiagnostics(req: Request, res: Response, next: NextFunction): void {
  const path = req.path;
  if (!paths.has(path)) return next();
  const start = performance.now();
  const trace: { error?: string } = {};
  const hasAuthorization = Boolean(req.headers.authorization);
  const method = req.method;
  // close fires after normal completion and on a premature disconnect.
  res.once('close', () => {
    const status = res.writableFinished ? res.statusCode : null;
    const event = {
      path,
      method,
      status,
      durationMs: Math.round(performance.now() - start),
      outcome: status === null ? 'disconnected' : (trace.error ?? outcome(res, hasAuthorization)),
      ...(path === '/mcp' && { hasAuthorization }),
    };
    if (status === null || status >= 400 || trace.error) logger.warn(event);
    else logger.log(event);
  });
  if (path === '/mcp') return next();
  context.run(trace, next);
}
