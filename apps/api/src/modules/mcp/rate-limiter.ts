/**
 * Fixed one-minute windows in memory, per key (MCP.md §9). V1 runs one API process; a second
 * process would need a shared store (ADR-0009's trigger list applies).
 */
export class WindowRateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly windowMs = 60_000) {}

  /** Count one call for each key; false (and nothing counted) when any key is at its limit. */
  take(limits: ReadonlyArray<readonly [key: string, limit: number]>, now = Date.now()): boolean {
    const current = limits.map(([key, limit]) => {
      const w = this.windows.get(key);
      const fresh = !w || now - w.start >= this.windowMs;
      return { key, limit, w: fresh ? { start: now, count: 0 } : w };
    });
    if (current.some(({ limit, w }) => w.count >= limit)) return false;
    for (const { key, w } of current) this.windows.set(key, { start: w.start, count: w.count + 1 });
    if (this.windows.size > 10_000) this.sweep(now);
    return true;
  }

  private sweep(now: number) {
    for (const [key, w] of this.windows)
      if (now - w.start >= this.windowMs) this.windows.delete(key);
  }
}
