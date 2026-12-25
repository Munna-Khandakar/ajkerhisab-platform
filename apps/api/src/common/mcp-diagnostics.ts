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
// Only fixed labels may leave this boundary. Provider descriptions can include user input.
const clientReasons = new Map([
  ['failed to fetch client JWKS', 'jwks_fetch_failed'],
  ['client has no JWKS configured', 'jwks_missing'],
  ['client jwks_uri is not trusted', 'jwks_untrusted'],
  ['client assertion jti has already been used', 'assertion_reused'],
  ['client discovery does not provide a metadata resource transport', 'metadata_transport_missing'],
  ['client registered for private_key_jwt cannot use none', 'signed_client_received_none'],
  ['client registered for private_key_jwt must use client_assertion', 'assertion_required'],
  ['client is not registered for private_key_jwt authentication', 'unexpected_assertion'],
  ['client not found', 'client_not_found'],
  ['client is disabled', 'disabled_client'],
  ['client_id in body does not match assertion sub/iss', 'client_id_mismatch'],
  ['unsupported client_assertion_type', 'unsupported_assertion_type'],
  ['client assertion must include jti claim', 'missing_assertion_id'],
  ['client assertion signature verification failed', 'assertion_verification_failed'],
  ['client assertion aud does not match the endpoint', 'assertion_audience'],
  ['client assertion has expired', 'assertion_expired'],
  ['client assertion must include exp claim', 'missing_assertion_expiry'],
  ['malformed client assertion: invalid JWT header', 'malformed_assertion'],
  ['malformed client assertion: invalid JWT payload', 'malformed_assertion'],
  ['client registered for none cannot use client_secret_post', 'unexpected_secret'],
]);
interface Trace {
  error?: string;
  clientReason?: string;
  assertionPresent?: boolean;
}
const context = new AsyncLocalStorage<Trace>();

// Better Auth may return an APIError or a plain OAuth error. Never retain raw fields.
export function noteOAuthError(result: unknown, assertionPresent = false): void {
  const trace = context.getStore();
  if (!trace || !result || typeof result !== 'object') return;
  const body = 'body' in result ? result.body : result;
  if (
    body &&
    typeof body === 'object' &&
    'error' in body &&
    typeof body.error === 'string' &&
    errors.has(body.error)
  ) {
    trace.error = body.error;
    if (body.error === 'invalid_client') {
      const description = 'error_description' in body ? body.error_description : undefined;
      trace.clientReason =
        typeof description === 'string' ? (clientReasons.get(description) ?? 'other') : 'other';
      trace.assertionPresent = assertionPresent;
    }
  }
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
  const trace: Trace = {};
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
      ...(trace.clientReason &&
        path === '/api/auth/oauth2/token' && {
          clientReason: trace.clientReason,
          assertionPresent: trace.assertionPresent,
        }),
      ...(path === '/mcp' && { hasAuthorization }),
    };
    if (status === null || status >= 400 || trace.error) logger.warn(event);
    else logger.log(event);
  });
  if (path === '/mcp') return next();
  context.run(trace, next);
}
