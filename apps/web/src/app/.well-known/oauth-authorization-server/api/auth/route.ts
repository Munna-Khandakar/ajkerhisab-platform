import { serverEnv } from '@/lib/env';

/**
 * AI Connect discovery (RFC 8414 §3.1): AI applications look for the authorization server's
 * metadata at this path on the issuer's origin (the web app, ADR-0008/0010). Public, no
 * cookies; served by the API.
 */
export async function GET(): Promise<Response> {
  let upstream: Response;
  try {
    upstream = await fetch(
      new URL('/.well-known/oauth-authorization-server/api/auth', serverEnv().API_INTERNAL_URL),
      { cache: 'no-store', signal: AbortSignal.timeout(10_000) },
    );
  } catch {
    return Response.json(
      { error: 'temporarily_unavailable' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
  return new Response(await upstream.arrayBuffer(), {
    status: upstream.status,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
      'cache-control': upstream.ok ? 'public, max-age=300' : 'no-store',
    },
  });
}
