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
type Rejection =
  | 'token_expired'
  | 'invalid_audience'
  | 'invalid_issuer'
  | 'invalid_signature'
  | 'unknown_signing_key'
  | 'verification_failed'
  | 'no_token_payload'
  | 'invalid_claims'
  | 'workspace_missing'
  | 'no_active_grant'
  | 'token_predates_grant'
  | 'grant_expired'
  | 'feature_disabled';

interface Trace {
  resourceDefaulted?: boolean;
  grantType?: 'authorization_code' | 'refresh_token' | 'other';
  resourcePresent?: boolean;
  refreshTokenIssued?: boolean;
  accessReason?: Rejection;
  error?: string;
  clientReason?: string;
  assertionPresent?: boolean;
}
const context = new AsyncLocalStorage<Trace>();

export function noteResourceDefault(): void {
  const trace = context.getStore();
  if (trace) trace.resourceDefaulted = true;
}

export function noteTokenRequest(grant: unknown, resource: unknown): void {
  const trace = context.getStore();
  if (!trace) return;
  trace.grantType = grant === 'authorization_code' || grant === 'refresh_token' ? grant : 'other';
  trace.resourcePresent = resource !== undefined;
}

export function rejectAccess(reason: Rejection): null {
  const trace = context.getStore();
  if (trace) trace.accessReason = reason;
  return null;
}

function jwtFailure(error: unknown): Rejection {
  if (!error || typeof error !== 'object' || !('code' in error)) return 'verification_failed';
  switch (error.code) {
    case 'ERR_JWT_EXPIRED':
      return 'token_expired';
    case 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED':
      return 'invalid_signature';
    case 'ERR_JWKS_NO_MATCHING_KEY':
      return 'unknown_signing_key';
    case 'ERR_JWT_CLAIM_VALIDATION_FAILED':
      if ('claim' in error && error.claim === 'aud') return 'invalid_audience';
      if ('claim' in error && error.claim === 'iss') return 'invalid_issuer';
      return 'invalid_claims';
    default:
      return 'verification_failed';
  }
}

// Better Auth masks several JOSE failures. Only inspect an ambiguous rejection
// inside a traced request. Even a successful diagnostic check must return null.
export async function rejectBearer(error: unknown, check: () => Promise<unknown>): Promise<null> {
  if (!context.getStore()) return null;
  if (error instanceof Error) {
    if (error.message === 'token expired') return rejectAccess('token_expired');
    if (error.message === 'no token payload') return rejectAccess('no_token_payload');
    if (error.message === 'invalid access token') {
      try {
        await check();
      } catch (detail) {
        return rejectAccess(jwtFailure(detail));
      }
    }
  }
  return rejectAccess(jwtFailure(error));
}

// Better Auth may return an APIError or a plain OAuth error. Never retain raw fields.
export function noteOAuthError(result: unknown, assertionPresent = false): void {
  const trace = context.getStore();
  if (!trace || !result || typeof result !== 'object') return;
  const body = 'body' in result ? result.body : result;
  if (trace.grantType && body && typeof body === 'object' && 'access_token' in body) {
    trace.refreshTokenIssued = 'refresh_token' in body && typeof body.refresh_token === 'string';
  }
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
      ...(path === '/api/auth/oauth2/authorize' &&
        trace.resourceDefaulted && { resourceDefaulted: true }),
      ...(trace.clientReason &&
        path === '/api/auth/oauth2/token' && {
          clientReason: trace.clientReason,
          assertionPresent: trace.assertionPresent,
        }),
      ...(path === '/api/auth/oauth2/token' &&
        trace.grantType && {
          grantType: trace.grantType,
          resourcePresent: trace.resourcePresent,
          ...(trace.refreshTokenIssued !== undefined && {
            refreshTokenIssued: trace.refreshTokenIssued,
          }),
        }),
      ...(path === '/mcp' && {
        hasAuthorization,
        ...(status === 401 && {
          accessReason:
            trace.accessReason ?? (hasAuthorization ? 'unclassified' : 'missing_authorization'),
        }),
      }),
    };
    if (status === null || status >= 400 || trace.error) logger.warn(event);
    else logger.log(event);
  });
  context.run(trace, next);
}
