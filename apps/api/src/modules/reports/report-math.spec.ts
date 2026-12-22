import { describe, expect, it } from 'vitest';
import { shareBasisPoints } from './report-math.js';

describe('shareBasisPoints', () => {
  it('rounds half up in basis points', () => {
    expect(shareBasisPoints(1n, 3n)).toBe(3333); // 33.333…%
    expect(shareBasisPoints(2n, 3n)).toBe(6667); // 66.666…%
    expect(shareBasisPoints(1n, 8n)).toBe(1250);
    expect(shareBasisPoints(1n, 20000n)).toBe(1); // 0.005% rounds up to 0.01%
    expect(shareBasisPoints(1n, 20001n)).toBe(0);
    expect(shareBasisPoints(5n, 5n)).toBe(10000);
  });

  it('is null when the share is not meaningful', () => {
    expect(shareBasisPoints(0n, 10n)).toBeNull();
    expect(shareBasisPoints(-5n, 10n)).toBeNull();
    expect(shareBasisPoints(5n, 0n)).toBeNull();
    expect(shareBasisPoints(5n, -10n)).toBeNull();
  });

  it('stays exact for very large amounts', () => {
    const total = 10n ** 17n;
    expect(shareBasisPoints(total / 4n, total)).toBe(2500);
  });
});
