/**
 * `part` as a share of `total` in basis points (1/100 of a percent), rounded half up in exact
 * integer arithmetic: floor((part × 10000 × 2 + total) / (2 × total)). Null when the share
 * isn't meaningful: a total or part of zero or below (e.g. a month of refunds only).
 */
export function shareBasisPoints(part: bigint, total: bigint): number | null {
  if (total <= 0n || part <= 0n) return null;
  return Number((part * 20000n + total) / (2n * total));
}
