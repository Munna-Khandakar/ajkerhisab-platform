/**
 * Backend-for-frontend proxy rules (ADR-0008). The browser only talks to the web origin:
 *   /api/auth/*  →  API /api/auth/*   (Better Auth: sign-in, callbacks, sign-out)
 *   /api/v1/*    →  API /v1/*         (REST)
 * Session cookies therefore stay first-party, HttpOnly and SameSite=Lax on the web origin.
 * Pure functions here; the route handler does the I/O.
 */

/** Map the catch-all segments after /api to an upstream path, or null when not proxied. */
export function upstreamPath(segments: readonly string[]): string | null {
  if (segments.length < 2) return null;
  if (
    segments.some((s) => s === '' || s === '.' || s === '..' || s.includes('/') || s.includes('\\'))
  )
    return null;
  const [head, ...rest] = segments;
  const encoded = rest.map(encodeURIComponent).join('/');
  if (head === 'auth') return `/api/auth/${encoded}`;
  if (head === 'v1') return `/v1/${encoded}`;
  return null;
}

/** Request headers forwarded to the API. Everything else (e.g. Host, Connection) is dropped. */
const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'content-type',
  'cookie',
  // Financial writes: retries with the same key are replayed, not repeated (ADR-0008).
  'idempotency-key',
  'origin',
  'referer',
  'sec-fetch-dest',
  'sec-fetch-mode',
  'sec-fetch-site',
  'user-agent',
  'x-request-id',
];

/**
 * The client IP as seen by the web server. Behind exactly one trusted proxy (Traefik), the
 * last X-Forwarded-For entry is the address that proxy saw; earlier entries are client-supplied.
 */
export function clientIp(headers: Headers): string | null {
  const xff = headers.get('x-forwarded-for');
  const last = xff
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .at(-1);
  return last && /^[0-9a-fA-F:.]{2,45}$/.test(last) ? last : null;
}

export function upstreamRequestHeaders(incoming: Headers): Headers {
  const out = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = incoming.get(name);
    if (value !== null) out.set(name, value);
  }
  const ip = clientIp(incoming);
  if (ip) out.set('x-forwarded-for', ip);
  return out;
}

const DROPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-encoding', // fetch already decoded the body
  'content-length',
  'set-cookie', // copied separately to keep multiple cookies intact
  'x-powered-by',
]);

export function downstreamResponseHeaders(upstream: Headers): Headers {
  const out = new Headers();
  upstream.forEach((value, name) => {
    if (!DROPPED_RESPONSE_HEADERS.has(name)) out.set(name, value);
  });
  for (const cookie of upstream.getSetCookie()) out.append('set-cookie', cookie);
  // Authenticated responses must never be stored by shared caches.
  if (!out.has('cache-control')) out.set('cache-control', 'private, no-store');
  return out;
}
