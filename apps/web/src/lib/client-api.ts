import type { ApiError } from '@ajkerhisab/contracts';
import { hardNavigate } from './browser';

/** Error thrown by `api()`: carries the HTTP status and the API's message and field issues. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues: ApiError['issues'] = [],
    /** Stable reason for business-rule errors, e.g. "duplicate_name". */
    readonly code?: string,
  ) {
    super(message);
  }
}

/**
 * Browser call to the API through the same-origin proxy (/api/v1). Cookies are sent
 * automatically; the browser adds the Origin header the API's CSRF check requires.
 */
export async function api<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      ...rest,
      credentials: 'same-origin',
      headers: {
        accept: 'application/json',
        ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiRequestError(0, 'offline');
  }
  if (res.status === 401 && typeof window !== 'undefined') {
    hardNavigate('/sign-in');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as Partial<ApiError> | null;
    throw new ApiRequestError(
      res.status,
      body?.message ?? res.statusText,
      body?.issues ?? [],
      body?.code,
    );
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** POST to a Better Auth endpoint through the proxy (/api/auth). */
export async function authPost<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/auth${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError(0, 'offline');
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiRequestError(res.status, data?.message ?? res.statusText);
  }
  return (await res.json().catch(() => ({}))) as T;
}
