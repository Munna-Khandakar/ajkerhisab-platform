import { describe, expect, it } from 'vitest';
import { BANGLADESH_TAX_RULE } from '@ajkerhisab/calculators';
import { taxIncomeYearSchema, taxpayerCategorySchema, type TaxIncome } from '@ajkerhisab/contracts';
import {
  coversDate,
  currentIncomeYear,
  defaultCategoryIds,
  emptyForm,
  formFromInputs,
  TAX_INCOME_YEARS,
  taxPlan,
  type TaxForm,
} from './tax-plan';

const income: TaxIncome = {
  incomeYear: '2026-27',
  from: '2026-07-01',
  to: '2027-06-30',
  asOf: '2026-12-22',
  categories: [
    {
      categoryId: 'sal',
      name: 'Salary',
      defaultKey: 'salary',
      parentDefaultKey: null,
      archived: false,
      actual: '60000000',
      due: '0',
      projected: '25000000',
    },
    {
      categoryId: 'free',
      name: 'Freelancing',
      defaultKey: 'freelance',
      parentDefaultKey: null,
      archived: false,
      actual: '0',
      due: '0',
      projected: '0',
    },
    {
      categoryId: 'bonus',
      name: 'Salary › Bonus',
      defaultKey: null,
      parentDefaultKey: 'salary',
      archived: false,
      actual: '0',
      due: '0',
      projected: '0',
    },
    {
      categoryId: 'gift',
      name: 'Gifts',
      defaultKey: null,
      parentDefaultKey: null,
      archived: false,
      actual: '1000000',
      due: '0',
      projected: '0',
    },
  ],
};

const form = (extra: Partial<TaxForm> = {}): TaxForm => ({
  ...emptyForm(defaultCategoryIds(income)),
  confirmed: true,
  ...extra,
});

describe('tax plan', () => {
  it('matches the calculator and contracts on the covered years and categories', () => {
    expect(TAX_INCOME_YEARS).toEqual(taxIncomeYearSchema.options);
    expect(Object.keys(BANGLADESH_TAX_RULE.thresholdsTaka)).toEqual(taxpayerCategorySchema.options);
  });

  it('picks the income year containing today, or the latest covered one', () => {
    expect(currentIncomeYear('2026-12-22')).toBe('2026-27');
    expect(currentIncomeYear('2026-06-30')).toBe('2025-26');
    expect(currentIncomeYear('2026-07-01')).toBe('2026-27');
    expect(currentIncomeYear('2030-01-01')).toBe('2026-27');
    expect(coversDate('2027-06-30')).toBe(true);
    expect(coversDate('2027-07-01')).toBe(false);
  });

  it('counts Salary and Freelancing by default, with recurring income ahead', () => {
    expect(defaultCategoryIds(income)).toEqual(['sal', 'free', 'bonus']);
    // ৳6,00,000 so far + ৳2,50,000 ahead − ৳1,50,000 exemptions = ৳7,00,000 taxable → ৳30,000.
    const plan = taxPlan(form({ exemptions: '150,000' }), income, '2026-27');
    expect(plan.gross).toEqual({
      actual: '60000000',
      due: '0',
      projected: '25000000',
      expected: '0',
      gross: '85000000',
    });
    expect(plan.taxable).toBe('70000000');
    expect(plan.result?.liability.minor).toBe(3_000_000n);
    expect(plan.errors).toEqual({});
  });

  it('leaves out the forecast, adds expected income and other categories when chosen', () => {
    const plan = taxPlan(
      form({ includeForecast: false, expected: '50,000', categoryIds: ['sal', 'gift'] }),
      income,
      '2026-27',
    );
    expect(plan.gross).toEqual({
      actual: '61000000',
      due: '0',
      projected: '0',
      expected: '5000000',
      gross: '66000000',
    });
  });

  it('counts recurring income due but not recorded with the forecast', () => {
    const withDue: TaxIncome = {
      ...income,
      categories: income.categories.map((c) =>
        c.categoryId === 'sal' ? { ...c, due: '8000000' } : c,
      ),
    };
    expect(taxPlan(form(), withDue, '2026-27').gross).toMatchObject({
      due: '8000000',
      gross: '93000000',
    });
    expect(taxPlan(form({ includeForecast: false }), withDue, '2026-27').gross).toMatchObject({
      due: '0',
      gross: '60000000',
    });
  });

  it('counts an archived Salary that still has income this year by default', () => {
    const archived: TaxIncome = {
      ...income,
      categories: [{ ...income.categories[0]!, archived: true }],
    };
    expect(defaultCategoryIds(archived)).toEqual(['sal']);
  });

  it('uses a typed gross income instead of records', () => {
    const plan = taxPlan(form({ source: 'typed', typedIncome: '৭,০০,০০০' }), null, '2026-27');
    expect(plan.taxable).toBe('70000000');
    expect(plan.inputs).toMatchObject({
      source: 'typed',
      categoryIds: [],
      typedIncome: '70000000',
    });
    expect(taxPlan(form({ source: 'typed' }), null, '2026-27').errors.typedIncome).toBe('required');
  });

  it('points at the field that is wrong', () => {
    const e = (extra: Partial<TaxForm>) => taxPlan(form(extra), income, '2026-27').errors;
    expect(e({ exemptions: 'abc' })).toEqual({ exemptions: 'invalidAmount' });
    expect(e({ exemptions: '900,000' })).toEqual({ exemptions: 'exemptionsTooHigh' });
    expect(e({ dependants: '21' })).toEqual({ dependants: 'invalidDependants' });
    expect(e({ dependants: '১' })).toEqual({});
    expect(e({ rebate: '1,000,000' })).toEqual({ rebate: 'rebateTooHigh' });
    expect(e({ confirmed: false })).toEqual({ confirmed: 'confirm' });
  });

  it('shows no result until the circumstances are confirmed, but can still save', () => {
    const plan = taxPlan(form({ confirmed: false }), income, '2026-27');
    expect(plan.result).toBeNull();
    expect(plan.inputs).not.toBeNull();
  });

  it('round-trips a saved scenario through the form', () => {
    const original = form({ exemptions: '150,000.50', rebate: '1,000', dependants: '2' });
    const { inputs } = taxPlan(original, income, '2026-27');
    expect(inputs).toMatchObject({
      exemptions: '15000050',
      rebate: '100000',
      eligibleDependants: 2,
    });
    const back = formFromInputs(inputs!);
    expect(taxPlan({ ...back, confirmed: true }, income, '2026-27').inputs).toEqual(inputs);
    expect(back.confirmed).toBe(false);
  });
});
