import { monthlySavingRequired } from '@ajkerhisab/calculators';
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
  const target = safeParseMoney(input.target);
  if (!target.success || target.data.minor <= 0n) {
    return { ok: false, field: 'target', message: 'Enter a target amount greater than zero.' };
  }
  const saved = input.saved.trim() === '' ? safeParseMoney('0') : safeParseMoney(input.saved);
  if (!saved.success || saved.data.minor < 0n) {
    return {
      ok: false,
      field: 'saved',
      message: 'Enter the amount saved so far (or leave it empty).',
    };
  }
  const months = Number(toLatinDigits(input.months.trim()));
  if (!Number.isInteger(months) || months < 1 || months > 600) {
    return {
      ok: false,
      field: 'months',
      message: 'Enter a whole number of months between 1 and 600.',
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
