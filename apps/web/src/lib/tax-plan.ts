import { BANGLADESH_TAX_RULE, calculateIncomeTax } from '@ajkerhisab/calculators';
import {
  dependantTextSchema,
  type TaxIncome,
  type TaxIncomeYear,
  type TaxpayerCategory,
  type TaxScenarioInputs,
} from '@ajkerhisab/contracts';
import { toLatinDigits } from '@ajkerhisab/i18n';
import { money } from '@ajkerhisab/money';
import { amountInputValue, parseAmountInput } from './money';

/**
 * The workspace-linked tax estimate (P5-07). Pure: the page's form and your income for the year
 * in, gross and taxable income and the calculator's result out. Amounts are minor-unit strings.
 * The tax itself comes from `@ajkerhisab/calculators`, never from here.
 */

/** Income years the current tax rule covers, oldest first. */
export const TAX_INCOME_YEARS = Object.keys(BANGLADESH_TAX_RULE.years) as TaxIncomeYear[];

/** The July–June income year containing `today`, or the latest covered year. */
export function currentIncomeYear(today: string): TaxIncomeYear {
  const year = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 7 ? 1 : 0);
  const name = `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  return (TAX_INCOME_YEARS as string[]).includes(name)
    ? (name as TaxIncomeYear)
    : TAX_INCOME_YEARS.at(-1)!;
}

/** What the page's inputs hold: text as typed, so errors can point at a field. */
export interface TaxForm {
  source: 'records' | 'typed';
  categoryIds: string[];
  includeForecast: boolean;
  expected: string;
  typedIncome: string;
  exemptions: string;
  category: TaxpayerCategory;
  dependants: string;
  firstTime: boolean;
  rebate: string;
  surcharge: string;
  paid: string;
  confirmed: boolean;
}

export type TaxField =
  | 'expected'
  | 'typedIncome'
  | 'exemptions'
  | 'dependants'
  | 'rebate'
  | 'surcharge'
  | 'paid'
  | 'confirmed';
export type TaxError =
  | 'invalidAmount'
  | 'required'
  | 'exemptionsTooHigh'
  | 'invalidDependants'
  | 'rebateTooHigh'
  | 'confirm';

/** The categories counted by default: Salary and Freelance (the seeded ones). */
export function defaultCategoryIds(income: TaxIncome): string[] {
  return income.categories
    .filter((c) => c.defaultKey === 'salary' || c.defaultKey === 'freelance')
    .filter((c) => !c.archived)
    .map((c) => c.categoryId);
}

export function emptyForm(categoryIds: string[] = []): TaxForm {
  return {
    source: 'records',
    categoryIds,
    includeForecast: true,
    expected: '',
    typedIncome: '',
    exemptions: '',
    category: 'general',
    dependants: '0',
    firstTime: false,
    rebate: '',
    surcharge: '',
    paid: '',
    confirmed: false,
  };
}

export interface GrossIncome {
  actual: string;
  projected: string;
  expected: string;
  gross: string;
}

export type TaxPlan = {
  errors: Partial<Record<TaxField, TaxError>>;
  gross: GrossIncome | null;
  taxable: string | null;
  result: ReturnType<typeof calculateIncomeTax> | null;
  /** The scenario to save, when every input is valid. */
  inputs: TaxScenarioInputs | null;
};

/** The calculator's limit: at most 20 minor-unit digits. */
const MAX_MINOR = 99_999_999_999_999_999_999n;
const parse = (text: string) => {
  const minor = parseAmountInput(text);
  return minor !== null && BigInt(minor) <= MAX_MINOR ? minor : null;
};
/** An optional amount: empty is zero; anything else must parse. */
const optional = (text: string) => (text.trim() ? parse(text) : '0');

export function taxPlan(
  form: TaxForm,
  income: TaxIncome | null,
  incomeYear: TaxIncomeYear,
): TaxPlan {
  const errors: TaxPlan['errors'] = {};
  const amount = (field: TaxField, text: string) => {
    const value = optional(text);
    if (value === null) errors[field] = 'invalidAmount';
    return value;
  };
  const expected = amount('expected', form.expected);
  const exemptions = amount('exemptions', form.exemptions);
  const rebate = amount('rebate', form.rebate);
  const surcharge = amount('surcharge', form.surcharge);
  const paid = amount('paid', form.paid);
  let typedIncome: string | null = '0';
  if (form.source === 'typed') {
    typedIncome = form.typedIncome.trim() ? parse(form.typedIncome) : null;
    if (typedIncome === null) {
      errors.typedIncome = form.typedIncome.trim() ? 'invalidAmount' : 'required';
    }
  }
  const dependantsText = toLatinDigits(form.dependants.trim() || '0');
  const dependants = dependantTextSchema.safeParse(dependantsText).success
    ? Number(dependantsText)
    : null;
  if (dependants === null || dependants > 20) errors.dependants = 'invalidDependants';

  // Gross income: from the chosen categories (actual, projected, expected) or as typed.
  let gross: GrossIncome | null = null;
  if (form.source === 'typed' && typedIncome !== null) {
    gross = { actual: '0', projected: '0', expected: '0', gross: typedIncome };
  } else if (form.source === 'records' && income && expected !== null) {
    const chosen = new Set(form.categoryIds);
    let actual = 0n;
    let projected = 0n;
    for (const c of income.categories) {
      if (!chosen.has(c.categoryId)) continue;
      actual += BigInt(c.actual);
      if (form.includeForecast) projected += BigInt(c.projected);
    }
    const sum = actual + projected + BigInt(expected);
    const total = sum > MAX_MINOR ? MAX_MINOR : sum;
    gross = {
      actual: actual.toString(),
      projected: projected.toString(),
      expected,
      gross: (total > 0n ? total : 0n).toString(),
    };
  }

  let taxable: string | null = null;
  if (gross && exemptions !== null) {
    if (BigInt(exemptions) > BigInt(gross.gross)) errors.exemptions = 'exemptionsTooHigh';
    else taxable = (BigInt(gross.gross) - BigInt(exemptions)).toString();
  }

  let result: TaxPlan['result'] = null;
  if (
    taxable !== null &&
    dependants !== null &&
    rebate !== null &&
    surcharge !== null &&
    paid !== null &&
    !errors.dependants
  ) {
    try {
      result = calculateIncomeTax({
        incomeYear,
        category: form.category,
        income: money(BigInt(taxable)),
        eligibleDependants: dependants,
        firstTime: form.firstTime,
        rebate: money(BigInt(rebate)),
        surcharge: money(BigInt(surcharge)),
        paid: money(BigInt(paid)),
      });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      // The only reachable refusal with validated inputs: a rebate above the band tax.
      errors.rebate = 'rebateTooHigh';
    }
  }
  if (!form.confirmed) errors.confirmed = 'confirm';

  return {
    errors,
    gross,
    taxable,
    result: form.confirmed ? result : null,
    inputs:
      expected !== null &&
      exemptions !== null &&
      rebate !== null &&
      surcharge !== null &&
      paid !== null &&
      typedIncome !== null &&
      dependants !== null &&
      !errors.dependants
        ? {
            source: form.source,
            categoryIds: form.source === 'records' ? form.categoryIds : [],
            includeForecast: form.includeForecast,
            expected,
            typedIncome,
            exemptions,
            category: form.category,
            eligibleDependants: dependants,
            firstTime: form.firstTime,
            rebate,
            surcharge,
            paid,
          }
        : null,
  };
}

/** A saved scenario back into the form. */
export function formFromInputs(inputs: TaxScenarioInputs): TaxForm {
  const text = (minor: string) => (minor === '0' ? '' : amountInputValue(minor));
  return {
    source: inputs.source,
    categoryIds: inputs.categoryIds,
    includeForecast: inputs.includeForecast,
    expected: text(inputs.expected),
    typedIncome: inputs.source === 'typed' ? amountInputValue(inputs.typedIncome) : '',
    exemptions: text(inputs.exemptions),
    category: inputs.category,
    dependants: String(inputs.eligibleDependants),
    firstTime: inputs.firstTime,
    rebate: text(inputs.rebate),
    surcharge: text(inputs.surcharge),
    paid: text(inputs.paid),
    confirmed: false,
  };
}
