import { describe, expect, it } from 'vitest';
import { money } from '@ajkerhisab/money';
import { calculateLoan } from './loan.js';

describe('fixed-rate monthly amortization', () => {
  it('matches an independently calculated 36-month decimal reference', () => {
    // Python Decimal (80 digits): 500000 * r / (1-(1+r)^-36), r=9.5/1200
    // = 16016.47487039084562837… taka; ceil to poisha = 1601648.
    expect(
      calculateLoan({ principal: money(50_000_000n), annualRateBps: 950, months: 36 }).monthly
        .minor,
    ).toBe(1_601_648n);
  });
  it('handles zero interest with a smaller final installment', () => {
    const r = calculateLoan({ principal: money(10_000n), annualRateBps: 0, months: 3 });
    expect(r.monthly.minor).toBe(3_334n);
    expect(r.finalPayment.minor).toBe(3_332n);
    expect(r.total.minor).toBe(10_000n);
    expect(r.interest.minor).toBe(0n);
  });
  it('matches a one-period calculation including half-even interest', () => {
    const r = calculateLoan({ principal: money(10_001n), annualRateBps: 1200, months: 1 });
    expect(r.interest.minor).toBe(100n);
    expect(r.finalPayment.minor).toBe(10_101n);
  });
  it.each([0, 1, 950, 1200, 10_000])(
    'reconciles every payment at %s basis points',
    (annualRateBps) => {
      for (const months of [1, 3, 36, 360]) {
        const principal = money(50_000_000n);
        const r = calculateLoan({ principal, annualRateBps, months });
        expect(r.schedule.at(-1)!.balance.minor).toBe(0n);
        expect(r.schedule.reduce((s, row) => s + row.principal.minor, 0n)).toBe(principal.minor);
        expect(r.total.minor).toBe(principal.minor + r.interest.minor);
        expect(r.schedule.reduce((s, row) => s + row.payment.minor, 0n)).toBe(r.total.minor);
        expect(
          r.schedule.every((row) => row.balance.minor >= 0n && row.principal.minor >= 0n),
        ).toBe(true);
      }
    },
  );
  it('preserves precision above Number.MAX_SAFE_INTEGER', () => {
    const principal = money(90_071_992_547_409_931n);
    const r = calculateLoan({ principal, annualRateBps: 950, months: 360 });
    expect(r.total.minor - r.interest.minor).toBe(principal.minor);
  });
  it.each([
    { principal: money(0), annualRateBps: 950, months: 36 },
    { principal: money(-1), annualRateBps: 950, months: 36 },
    { principal: money(1), annualRateBps: 950.5, months: 36 },
    { principal: money(1), annualRateBps: 10_001, months: 36 },
    { principal: money(1), annualRateBps: -1, months: 36 },
    { principal: money(1), annualRateBps: 950, months: 361 },
    { principal: money(1), annualRateBps: 950, months: 0 },
    { principal: money(1), annualRateBps: 950, months: 1.5 },
  ])('rejects invalid inputs: %o', (input) =>
    expect(() => calculateLoan(input)).toThrow(RangeError),
  );
});
