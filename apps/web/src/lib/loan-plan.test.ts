import { describe, expect, it } from 'vitest';
import {
  formatRate,
  loanPlan,
  monthsUntil,
  parseRateBps,
  parseTermMonths,
  scheduleCsv,
} from './loan-plan';

describe('loan inputs', () => {
  it('reads a rate in either language, with or without %', () => {
    expect(parseRateBps('9.5')).toBe(950);
    expect(parseRateBps('৯.৫')).toBe(950);
    expect(parseRateBps('12 %')).toBe(1200);
    expect(parseRateBps('0')).toBe(0);
    expect(parseRateBps('100')).toBe(10_000);
    for (const bad of ['', '-1', '100.01', '9.555', 'abc', '09']) {
      expect(parseRateBps(bad)).toBeNull();
    }
  });

  it('shows a rate without trailing zeros', () => {
    expect(formatRate(1150)).toBe('11.5');
    expect(formatRate(1200)).toBe('12');
    expect(formatRate(5)).toBe('0.05');
    expect(formatRate(0)).toBe('0');
    expect(formatRate(10_000)).toBe('100');
  });

  it('reads a whole number of months from 1 to 360', () => {
    expect(parseTermMonths('36')).toBe(36);
    expect(parseTermMonths('৩৬০')).toBe(360);
    for (const bad of ['0', '361', '1.5', '', 'x']) expect(parseTermMonths(bad)).toBeNull();
  });

  it('counts payments left before a due date, from next month', () => {
    expect(monthsUntil('2027-12-31', '2026-12-22')).toBe(12);
    expect(monthsUntil('2027-01-05', '2026-12-22')).toBe(1);
    expect(monthsUntil('2026-12-31', '2026-12-22')).toBeNull();
    expect(monthsUntil('2026-01-01', '2026-12-22')).toBeNull();
    expect(monthsUntil(null, '2026-12-22')).toBeNull();
    expect(monthsUntil('2060-01-01', '2026-12-22')).toBeNull();
  });
});

describe('loan plan', () => {
  const thisMonth = '2026-12';

  it('gives the EMI and a calendar schedule starting next month', () => {
    // ৳1,00,000 at 12% for 12 months: EMI 8,884.8788… rounded up to ৳8,884.88.
    const plan = loanPlan({
      principal: '10000000',
      annualRateBps: 1200,
      months: 12,
      extra: '0',
      thisMonth,
    });
    expect(plan.monthly).toBe('888488');
    expect(plan.payments).toBe(12);
    expect(plan.firstMonth).toBe('2027-01');
    expect(plan.lastMonth).toBe('2027-12');
    expect(plan.schedule[0]).toEqual({
      month: '2027-01',
      payment: '888488',
      principal: '788488',
      interest: '100000',
      balance: '9211512',
    });
    expect(plan.schedule.at(-1)!.balance).toBe('0');
    expect(BigInt(plan.total) - BigInt(plan.interest)).toBe(10_000_000n);
    expect(plan.saving).toBeNull();
  });

  it('shows what an extra payment saves', () => {
    const plan = loanPlan({
      principal: '120000',
      annualRateBps: 0,
      months: 12,
      extra: '5000',
      thisMonth,
    });
    expect(plan.monthly).toBe('10000');
    expect(plan.payments).toBe(8);
    expect(plan.lastMonth).toBe('2027-08');
    expect(plan.saving).toEqual({ months: 4, interest: '0' });

    const withInterest = loanPlan({
      principal: '10000000',
      annualRateBps: 1200,
      months: 12,
      extra: '200000',
      thisMonth,
    });
    expect(withInterest.saving!.months).toBeGreaterThan(0);
    expect(BigInt(withInterest.saving!.interest)).toBeGreaterThan(0n);
  });

  it('refuses inputs the calculator does not accept', () => {
    expect(() =>
      loanPlan({ principal: '0', annualRateBps: 0, months: 12, extra: '0', thisMonth }),
    ).toThrow();
  });
});

describe('schedule CSV', () => {
  it('uses a BOM, CRLF and plain decimals', () => {
    const csv = scheduleCsv([
      {
        month: '2027-01',
        payment: '888488',
        principal: '788488',
        interest: '100000',
        balance: '5',
      },
    ]);
    expect(csv).toBe(
      '\uFEFFpayment_month,payment,principal,interest,balance\r\n' +
        '2027-01,8884.88,7884.88,1000.00,0.05\r\n',
    );
  });
});
