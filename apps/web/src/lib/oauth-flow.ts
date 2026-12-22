/*
 * AI Connect sign-in hand-off (ADR-0010). When an AI application starts connecting and the
 * user is signed out, Better Auth sends the browser to /sign-in with the authorization request
 * plus a signature. After sign-in we send the browser back to the authorization endpoint with
 * the original request, which then shows the consent screen. Pure functions.
 */

/** Parameters Better Auth adds to sign the redirect; not part of the original request. */
const SIGNATURE_PARAMS = new Set(['sig', 'exp', 'ba_iat', 'ba_pl', 'ba_param']);

/** True when the query is an authorization request Better Auth redirected here. */
export function isOAuthHandoff(query: URLSearchParams): boolean {
  return query.has('sig') && query.has('client_id') && query.get('response_type') === 'code';
}

/**
 * Same-origin URL that resumes the authorization after sign-in, or null when the query is not
 * an authorization hand-off. Only the authorization endpoint can be targeted: never an
 * arbitrary redirect.
 */
export function resumeAuthorizationUrl(query: URLSearchParams): string | null {
  if (!isOAuthHandoff(query)) return null;
  const original = new URLSearchParams();
  for (const [key, value] of query) if (!SIGNATURE_PARAMS.has(key)) original.append(key, value);
  return `/api/auth/oauth2/authorize?${original.toString()}`;
}
