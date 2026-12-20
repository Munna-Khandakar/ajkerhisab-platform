/** Container liveness probe for the web server. Does not call the API. */
export function GET() {
  return Response.json(
    { status: 'ok', service: 'web' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
