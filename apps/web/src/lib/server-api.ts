import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { meResponseSchema, type MeResponse } from '@ajkerhisab/contracts';
import { serverEnv } from './env';

export class ApiUnavailableError extends Error {}

/**
 * Server-side call to the API as the signed-in user (forwards the session cookie).
 * Per-request only: results are never stored in a shared cache.
 */
async function apiGet(path: string): Promise<Response> {
  const cookieHeader = (await cookies()).toString();
  try {
    return await fetch(new URL(path, serverEnv().API_INTERNAL_URL), {
      headers: { cookie: cookieHeader, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    throw new ApiUnavailableError('API unreachable');
  }
}

/** The signed-in user and their workspaces, or null when there is no valid session. Deduplicated per request. */
export const getMe = cache(async (): Promise<MeResponse | null> => {
  const res = await apiGet('/v1/me');
  if (res.status === 401) return null;
  if (!res.ok) throw new ApiUnavailableError(`API returned ${res.status}`);
  return meResponseSchema.parse(await res.json());
});
