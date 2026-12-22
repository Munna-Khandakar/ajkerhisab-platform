import { describe, expect, it } from 'vitest';
import { money } from '@ajkerhisab/money';
import { BANGLADESH_TAX_RULE, calculateIncomeTax, type TaxInput } from './tax.js';

const base: TaxInput = {
  incomeYear: '2025-26',
  category: 'general',
  income: money(0n),
  eligibleDependants: 0,
  firstTime: false,
  rebate: money(0n),
  surcharge: money(0n),
  paid: money(0n),
};
const tax = (taka: bigint, extra: Partial<TaxInput> = {}) =>
  calculateIncomeTax({ ...base, income: money(taka * 100n), ...extra });
describe('Finance Act 2026 ordinary individual estimate', () => {
  it('uses enacted rates rather than the earlier budget proposal', () => {
    expect(BANGLADESH_TAX_RULE.thresholdsTaka.general).toBe(400_000n);
    expect(tax(400_000n).liability.minor).toBe(0n);
    expect(tax(400_001n).liability.minor).toBe(500_000n);
    expect(tax(400_001n, { firstTime: true }).liability.minor).toBe(100_000n);
  });
  it.each([
    [700_000n, 30_000n],
    [1_100_000n, 90_000n],
    [1_600_000n, 190_000n],
    [3_600_000n, 690_000n],
    [3_600_001n, 690_000n],
    [4_600_000n, 990_000n],
  ])('calculates band endpoint %s', (income, expected) => {
    const r = tax(income);
    const fractional = income === 3_600_001n ? 30n : 0n;
    expect(r.slab.minor).toBe(expected * 100n + fractional);
    expect(r.rows.reduce((sum, row) => sum + row.income.minor, 0n)).toBe(income * 100n);
    expect(r.rows.reduce((sum, row) => sum + row.tax.minor, 0n)).toBe(r.slab.minor);
  });
  it.each(Object.entries(BANGLADESH_TAX_RULE.thresholdsTaka))(
    'applies category %s',
    (category, threshold) => {
      const extra = { category: category as TaxInput['category'] };
      expect(tax(threshold, extra).liability.minor).toBe(0n);
      expect(tax(threshold + 1n, extra).minimum.minor).toBe(500_000n);
      expect(tax(threshold + 50_000n, { ...extra, eligibleDependants: 1 }).liability.minor).toBe(
        0n,
      );
    },
  );
  it('charges each band’s rate on the first taka above its lower edge', () => {
    // Lower edges for the general threshold: 4,00,000 → 7,00,000 → 11,00,000 → 16,00,000 → 36,00,000.
    let edge = BANGLADESH_TAX_RULE.thresholdsTaka.general;
    for (const band of BANGLADESH_TAX_RULE.bands) {
      const marginal = tax(edge + 1n).slab.minor - tax(edge).slab.minor;
      expect(marginal).toBe(BigInt(band.rate)); // band.rate % of 1 taka = band.rate poisha
      if (band.widthTaka === null) break;
      edge += band.widthTaka;
    }
    expect(edge).toBe(3_600_000n);
  });
  it('applies the minimum tax until slab tax passes it', () => {
    // ৳5,000 of slab tax is ৳50,000 above the threshold at 10%.
    expect(tax(449_999n).slab.minor).toBe(499_990n);
    expect(tax(449_999n).liability.minor).toBe(500_000n);
    expect(tax(450_000n).liability.minor).toBe(500_000n);
    expect(tax(450_001n).liability.minor).toBe(500_010n);
    // First-time taxpayers: ৳1,000, which slab tax passes ৳10,000 above the threshold.
    expect(tax(405_000n, { firstTime: true }).liability.minor).toBe(100_000n);
    expect(tax(410_001n, { firstTime: true }).liability.minor).toBe(100_010n);
  });
  it('raises the threshold by ৳50,000 per eligible dependant, up to 20', () => {
    expect(tax(1_400_000n, { eligibleDependants: 20 }).liability.minor).toBe(0n);
    expect(tax(1_400_001n, { eligibleDependants: 20 }).minimum.minor).toBe(500_000n);
  });
  it('records who reviewed this rule version and when (Q-02)', () => {
    expect(BANGLADESH_TAX_RULE.review.reviewedOn >= BANGLADESH_TAX_RULE.verifiedOn).toBe(true);
    expect(BANGLADESH_TAX_RULE.review.reviewedBy).not.toBe('');
  });
  it('maps July–June income years to the correct assessment year', () => {
    expect(tax(700_000n).assessmentYear).toBe('2026-27');
    expect(tax(700_000n, { incomeYear: '2026-27' }).assessmentYear).toBe('2027-28');
    expect(tax(700_000n, { incomeYear: '2026-27' }).liability.minor).toBe(3_000_000n);
  });
  it('applies a verified rebate, minimum floor, surcharge and paid credits in order', () => {
    const r = tax(700_000n, {
      rebate: money(2_900_000n),
      surcharge: money(20_000n),
      paid: money(600_000n),
    });
    expect(r.liability.minor).toBe(520_000n);
    expect(r.remaining.minor).toBe(0n);
    expect(r.excess.minor).toBe(80_000n);
  });
  it('rounds fractional band tax half-even to poisha', () => {
    expect(calculateIncomeTax({ ...base, income: money(70_000_010n) }).slab.minor).toBe(3_000_002n);
    expect(calculateIncomeTax({ ...base, income: money(70_000_030n) }).slab.minor).toBe(3_000_004n);
  });
  it.each([
    { incomeYear: '2027-28' },
    { category: 'unknown' },
    { income: money(-1) },
    { eligibleDependants: -1 },
    { eligibleDependants: 1.5 },
    { eligibleDependants: 21 },
    { paid: money(-1) },
    { rebate: money(1) },
  ])('rejects unsupported input %o', (extra) => {
    expect(() => calculateIncomeTax({ ...base, ...extra } as TaxInput)).toThrow(RangeError);
  });
});
