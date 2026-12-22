import { describe, expect, it } from 'vitest';
import { WindowRateLimiter } from './rate-limiter.js';

describe('WindowRateLimiter', () => {
  it('allows up to the limit in a window, then refuses until the next one', () => {
    const limiter = new WindowRateLimiter(60_000);
    const keys = [['grant:a', 2]] as const;
    expect(limiter.take(keys, 0)).toBe(true);
    expect(limiter.take(keys, 1_000)).toBe(true);
    expect(limiter.take(keys, 2_000)).toBe(false);
    expect(limiter.take(keys, 60_000)).toBe(true);
  });

  it('counts nothing when any key is full', () => {
    const limiter = new WindowRateLimiter(60_000);
    expect(limiter.take([['user:u', 1]], 0)).toBe(true);
    expect(
      limiter.take(
        [
          ['grant:a', 5],
          ['user:u', 1],
        ],
        1,
      ),
    ).toBe(false);
    // grant:a was not counted by the refused call.
    for (let i = 0; i < 5; i++) expect(limiter.take([['grant:a', 5]], 2)).toBe(true);
    expect(limiter.take([['grant:a', 5]], 3)).toBe(false);
  });

  it('keeps keys apart', () => {
    const limiter = new WindowRateLimiter(60_000);
    expect(limiter.take([['grant:a', 1]], 0)).toBe(true);
    expect(limiter.take([['grant:b', 1]], 0)).toBe(true);
    expect(limiter.take([['grant:a', 1]], 0)).toBe(false);
  });
});
