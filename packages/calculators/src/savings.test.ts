import { describe, expect, it } from 'vitest';
import { money, multiply } from '@ajkerhisab/money';
import { monthlySavingRequired } from './index.js';

describe('monthlySavingRequired', () => {
  it('divides the remaining amount evenly', () => {
    const r = monthlySavingRequired({ target: money(12_000_000), saved: money(0), months: 12 });
    expect(r.monthly.minor).toBe(1_000_000n);
  });

  it('rounds up to the next poisha so the goal is always reached', () => {
    const r = monthlySavingRequired({ target: money(10_000), saved: money(0), months: 3 });
    expect(r.monthly.minor).toBe(3_334n);
    expect(multiply(r.monthly, 3n).minor >= r.remaining.minor).toBe(true);
  });

  it('never asks for a negative contribution once the goal is met', () => {
    const r = monthlySavingRequired({ target: money(5_000), saved: money(9_000), months: 2 });
    expect(r.remaining.minor).toBe(0n);
    expect(r.monthly.minor).toBe(0n);
  });

  it.each([0, -1, 1.5])('rejects months = %s', (months) => {
    expect(() => monthlySavingRequired({ target: money(1), saved: money(0), months })).toThrow(
      RangeError,
    );
  });
});
