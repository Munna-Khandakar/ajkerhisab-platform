import { monthlySavingRequired } from '@ajkerhisab/calculators';
import { monthTextSchema, savingsCalculatorSchema } from '@ajkerhisab/contracts';
import { formatMoney, safeParseMoney } from '@ajkerhisab/money';
import { toLatinDigits, type Locale } from '@ajkerhisab/i18n';

export interface SavingsFormInput {
  target: string;
  saved: string;
  months: string;
}

export type SavingsFormResult =
  | { ok: true; monthly: string; remaining: string; months: number }
  | { ok: false; field: keyof SavingsFormInput; message: string };

/**
 * Validate the public savings calculator form and compute the result.
 * Inputs stay in the browser: nothing is persisted, logged or sent to analytics.
 */
export function calculateSavingsPlan(
  input: SavingsFormInput,
  locale: Locale = 'en',
): SavingsFormResult {
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  const target = safeParseMoney(input.target);
  if (!target.success || target.data.minor <= 0n || target.data.minor.toString().length > 20) {
    return {
      ok: false,
      field: 'target',
      message: l('Enter a target amount greater than zero.', 'শূন্যের চেয়ে বেশি লক্ষ্যের পরিমাণ লিখুন।'),
    };
  }
  const saved = input.saved.trim() === '' ? safeParseMoney('0') : safeParseMoney(input.saved);
  if (!saved.success || saved.data.minor < 0n || saved.data.minor.toString().length > 20) {
    return {
      ok: false,
      field: 'saved',
      message: l(
        'Enter the amount saved so far (or leave it empty).',
        'ইতিমধ্যে জমানো পরিমাণ লিখুন অথবা ঘরটি খালি রাখুন।',
      ),
    };
  }
  const monthsText = toLatinDigits(input.months.trim());
  const months = Number(monthsText);
  const parsed = savingsCalculatorSchema.safeParse({
    target: target.data.minor.toString(),
    saved: saved.data.minor.toString(),
    months,
  });
  if (!monthTextSchema.safeParse(monthsText).success || !parsed.success) {
    return {
      ok: false,
      field: 'months',
      message: l(
        'Enter a whole number of months between 1 and 600.',
        '১ থেকে ৬০০-এর মধ্যে পূর্ণসংখ্যায় মাস লিখুন।',
      ),
    };
  }
  const result = monthlySavingRequired({ target: target.data, saved: saved.data, months });
  return {
    ok: true,
    monthly: formatMoney(result.monthly, { locale }),
    remaining: formatMoney(result.remaining, { locale }),
    months,
  };
}
