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

describe('extra monthly payments', () => {
  const base = { principal: money(50_000_000n), annualRateBps: 1200, months: 60 };

  it('changes nothing when the extra is zero', () => {
    expect(calculateLoan({ ...base, extraPayment: money(0n) })).toEqual(calculateLoan(base));
  });

  it('ends a zero-interest loan sooner, at the same EMI', () => {
    // ৳1,200 over 12 months is ৳100 a month; ৳50 extra clears it in 8.
    const result = calculateLoan({
      principal: money(120_000n),
      annualRateBps: 0,
      months: 12,
      extraPayment: money(5_000n),
    });
    expect(result.monthly.minor).toBe(10_000n);
    expect(result.schedule).toHaveLength(8);
    expect(result.schedule.every((p) => p.payment.minor === 15_000n)).toBe(true);
    expect(result.total.minor).toBe(120_000n);
  });

  it('saves interest and months, and still repays exactly the principal', () => {
    const plain = calculateLoan(base);
    const faster = calculateLoan({ ...base, extraPayment: money(500_000n) });
    expect(faster.monthly).toEqual(plain.monthly);
    expect(faster.schedule.length).toBeLessThan(plain.schedule.length);
    expect(faster.interest.minor).toBeLessThan(plain.interest.minor);
    expect(faster.schedule.at(-1)!.balance.minor).toBe(0n);
    const repaid = faster.schedule.reduce((sum, p) => sum + p.principal.minor, 0n);
    expect(repaid).toBe(base.principal.minor);
    expect(faster.total.minor).toBe(base.principal.minor + faster.interest.minor);
    const cap = plain.monthly.minor + 500_000n;
    expect(faster.schedule.every((p) => p.payment.minor <= cap)).toBe(true);
  });

  it('never ends with a balloon payment; at a high rate a poisha of rounding ends it early', () => {
    // Interest rounding used to eat the repayment: ৳1,73,380.76 at 76.10% over 345 months
    // ended with a ৳1,84,375.99 last payment. The payment rises a poisha instead.
    const steep = calculateLoan({
      principal: money(17_338_076n),
      annualRateBps: 7_610,
      months: 345,
    });
    expect(steep.monthly.minor).toBe(1_099_524n);
    expect(steep.finalPayment.minor).toBeLessThanOrEqual(steep.monthly.minor);
    expect(steep.schedule.reduce((sum, p) => sum + p.principal.minor, 0n)).toBe(17_338_076n);
    // ৳5,000 at 36% over 30 years: a poisha more each month ends it 32 months early.
    const long = calculateLoan({ principal: money(500_000n), annualRateBps: 3_600, months: 360 });
    expect(long.schedule).toHaveLength(328);
    expect(long.finalPayment.minor).toBeLessThanOrEqual(long.monthly.minor);
  });

  it('rejects a negative extra payment', () => {
    expect(() => calculateLoan({ ...base, extraPayment: money(-1n) })).toThrow(RangeError);
  });
});
