import 'server-only';
import { readinessResponseSchema, type ReadinessResponse } from '@ajkerhisab/contracts';
import { serverEnv } from './env';

export type ApiStatus = { reachable: true; readiness: ReadinessResponse } | { reachable: false };

/** Per-request API readiness probe (never cached). */
export async function getApiStatus(): Promise<ApiStatus> {
  try {
    const res = await fetch(new URL('/health/ready', serverEnv().API_INTERNAL_URL), {
      cache: 'no-store',
      signal: AbortSignal.timeout(2_000),
    });
    const parsed = readinessResponseSchema.safeParse(await res.json());
    return parsed.success ? { reachable: true, readiness: parsed.data } : { reachable: false };
  } catch {
    return { reachable: false };
  }
}
