import { describe, expect, it } from 'vitest';
import { loanCalculatorSchema, taxCalculatorSchema } from './calculators.js';

describe('public calculator contracts', () => {
  it.each(['', 'abc', '1.5', '-1', '1e2', '0x10', '9'.repeat(21)])(
    'rejects malformed minor amounts without throwing: %s',
    (principal) => {
      expect(
        loanCalculatorSchema.safeParse({ principal, annualRateBps: 950, months: 36 }).success,
      ).toBe(false);
    },
  );
  it('rejects unsupported taxpayer circumstances', () => {
    expect(
      taxCalculatorSchema.safeParse({
        incomeYear: '2026-27',
        category: 'general',
        income: '70000000',
        eligibleDependants: 0,
        firstTime: false,
        rebate: '0',
        surcharge: '0',
        paid: '0',
        ordinaryIncomeConfirmed: false,
      }).success,
    ).toBe(false);
  });
});
