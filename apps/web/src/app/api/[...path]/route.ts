import { downstreamResponseHeaders, upstreamPath, upstreamRequestHeaders } from '@/lib/bff';
import { serverEnv } from '@/lib/env';

/** Same-origin proxy to the NestJS API (see src/lib/bff.ts and ADR-0008). */
async function proxy(
  request: Request,
  { params }: RouteContext<'/api/[...path]'>,
): Promise<Response> {
  const { path } = await params;
  const target = upstreamPath(path);
  if (!target) {
    return Response.json(
      { statusCode: 404, error: 'Not Found', message: 'Not found.' },
      { status: 404 },
    );
  }
  const url = new URL(target, serverEnv().API_INTERNAL_URL);
  url.search = new URL(request.url).search;

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: request.method,
      headers: upstreamRequestHeaders(request.headers),
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return Response.json(
      {
        statusCode: 502,
        error: 'Bad Gateway',
        message: 'The service is unavailable. Please try again.',
      },
      { status: 502, headers: { 'cache-control': 'no-store' } },
    );
  }
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: downstreamResponseHeaders(upstream.headers),
  });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
