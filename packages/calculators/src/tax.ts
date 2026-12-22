import { divRound, money, type Money } from '@ajkerhisab/money';

/** Enacted Finance Act 2026, s160, Schedule 2, Part 1, paragraph A.
 * Gazette 30 June 2026, printed pp20424–20425 (PDF pp142–143).
 * Read from the government-hosted gazette on 2026-12-20, then checked against it by the project
 * owner on 2026-12-22 (Q-02). Tax rules change every year: when the next Finance Act is
 * gazetted, add a new versioned rule (never edit this one) and review it the same way.
 */
export const BANGLADESH_TAX_RULE = {
  version: 'bd-individual-finance-act-2026-v1',
  verifiedOn: '2026-12-20',
  /** Human review of this version (Q-02). */
  review: {
    reviewedOn: '2026-12-22',
    reviewedBy: 'project owner',
    nextReview: 'when the next Finance Act is gazetted',
  },
  source: 'https://taxeszone9dhaka.gov.bd/uploads/Finance_Act_2026_1786177371_0.pdf#page=142',
  rebateSource: 'https://bdlaws.minlaw.gov.bd/act-1429/section-51908.html',
  years: { '2025-26': '2026-27', '2026-27': '2027-28' },
  thresholdsTaka: {
    general: 400_000n,
    womenSenior: 450_000n,
    disabilityThirdGender: 525_000n,
    gazetted: 550_000n,
  },
  dependantAllowanceTaka: 50_000n,
  bands: [
    { widthTaka: 300_000n, rate: 10 },
    { widthTaka: 400_000n, rate: 15 },
    { widthTaka: 500_000n, rate: 20 },
    { widthTaka: 2_000_000n, rate: 25 },
    { widthTaka: null, rate: 30 },
  ],
  minimumTaka: 5_000n,
  newTaxpayerMinimumTaka: 1_000n,
} as const;
export type TaxIncomeYear = keyof typeof BANGLADESH_TAX_RULE.years;
export type TaxCategory = keyof typeof BANGLADESH_TAX_RULE.thresholdsTaka;
export interface TaxInput {
  incomeYear: TaxIncomeYear;
  category: TaxCategory;
  /** Already adjusted taxable income at ordinary progressive rates. */
  income: Money;
  eligibleDependants: number;
  firstTime: boolean;
  /** Verified amounts supplied by the user; eligibility is not calculated here. */
  rebate: Money;
  surcharge: Money;
  paid: Money;
}

/** Planning estimate only. No special-rate/final/turnover tax or filing-time adjustments. */
export function calculateIncomeTax(input: TaxInput) {
  const rule = BANGLADESH_TAX_RULE;
  if (
    !Object.hasOwn(rule.years, input.incomeYear) ||
    !Object.hasOwn(rule.thresholdsTaka, input.category)
  )
    throw new RangeError('Unsupported income year or taxpayer category');
  for (const amount of [input.income, input.rebate, input.surcharge, input.paid]) {
    if (
      amount.currency !== 'BDT' ||
      amount.minor < 0n ||
      amount.minor > 99_999_999_999_999_999_999n
    )
      throw new RangeError('Expected a nonnegative BDT amount of at most 20 minor-unit digits');
  }
  if (
    !Number.isInteger(input.eligibleDependants) ||
    input.eligibleDependants < 0 ||
    input.eligibleDependants > 20
  )
    throw new RangeError('Expected 0–20 eligible dependants');
  const threshold =
    (rule.thresholdsTaka[input.category] +
      BigInt(input.eligibleDependants) * rule.dependantAllowanceTaka) *
    100n;
  let remaining = input.income.minor > threshold ? input.income.minor - threshold : 0n;
  const rows: { income: Money; rate: number; tax: Money }[] = [
    {
      income: money(input.income.minor < threshold ? input.income.minor : threshold),
      rate: 0,
      tax: money(0n),
    },
  ];
  let slab = 0n;
  for (const band of rule.bands) {
    const width = band.widthTaka === null ? remaining : band.widthTaka * 100n;
    const part = remaining < width ? remaining : width;
    // Estimate convention: each band rounds half-even to poisha. Filing rounding is
    // outside this estimator; no floating point or implicit rounding is used.
    const tax = divRound(part * BigInt(band.rate), 100n, 'half-even');
    rows.push({ income: money(part), rate: band.rate, tax: money(tax) });
    slab += tax;
    remaining -= part;
  }
  if (input.rebate.minor > slab) throw new RangeError('Verified rebate cannot exceed slab tax');
  const minimum =
    input.income.minor > threshold
      ? (input.firstTime ? rule.newTaxpayerMinimumTaka : rule.minimumTaka) * 100n
      : 0n;
  const afterRebate = slab - input.rebate.minor;
  const beforeSurcharge = afterRebate > minimum ? afterRebate : minimum;
  const liability = beforeSurcharge + input.surcharge.minor;
  const difference = liability - input.paid.minor;
  return {
    ruleVersion: rule.version,
    incomeYear: input.incomeYear,
    assessmentYear: rule.years[input.incomeYear],
    threshold: money(threshold),
    slab: money(slab),
    minimum: money(minimum),
    rebate: input.rebate,
    surcharge: input.surcharge,
    paid: input.paid,
    liability: money(liability),
    remaining: money(difference > 0n ? difference : 0n),
    excess: money(difference < 0n ? -difference : 0n),
    rows,
  };
}
