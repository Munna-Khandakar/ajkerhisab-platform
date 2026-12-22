import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIES } from './lib/session-cookie';

/**
 * Optimistic routing only: send visitors without a session cookie to sign-in. It never
 * authorizes anything — the API checks the session on every request, and the app layout
 * verifies it server-side before rendering.
 */
export function proxy(request: NextRequest) {
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (hasSession) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/sign-in';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except sign-in, the API proxy, health checks, OAuth discovery (AI Connect) and
  // static assets.
  matcher: ['/((?!sign-in|api/|healthz|\\.well-known/|_next/|icon.svg|favicon.ico|robots.txt).*)'],
};
