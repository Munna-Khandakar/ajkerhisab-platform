import { formatMoney, fromMinorString, safeParseMoney } from '@ajkerhisab/money';
import { statementBalanceSchema, transactionAmountSchema } from '@ajkerhisab/contracts';
import { localizeDigits, type Locale } from '@ajkerhisab/i18n';

/** Display an API amount (integer minor-unit string) as BDT, e.g. "৳১২,৩৪,৫৬৭.৫০". */
export function formatBdt(minor: string, locale: Locale): string {
  return formatMoney(fromMinorString(minor, 'BDT'), { locale });
}

/**
 * Parse what the user typed ("1,250.50", "১২৫০.৫", "৳500") into an API amount, exactly.
 * Returns null for anything that isn't a valid non-negative amount with at most 2 decimals.
 */
export function parseAmountInput(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return '0';
  const parsed = safeParseMoney(trimmed, 'BDT');
  if (!parsed.success || parsed.data.minor < 0n) return null;
  return parsed.data.minor.toString();
}

/**
 * Amount for an editable field: minor units → "1250.50" (no grouping), in the locale's digits
 * ("১২৫০.৫০" in Bangla); either digit set parses back.
 */
export function amountInputValue(minor: string, locale: Locale = 'en'): string {
  const value = BigInt(minor);
  const whole = value / 100n;
  const fraction = (value % 100n).toString().padStart(2, '0');
  return localizeDigits(fraction === '00' ? whole.toString() : `${whole}.${fraction}`, locale);
}

/**
 * Parse a transaction amount: like `parseAmountInput`, but it must be more than zero and at
 * most ৳1,000,000,000.00 (FR-TX-001). Returns the minor-unit string, or null.
 */
export function parseTransactionAmount(text: string): string | null {
  if (!text.trim()) return null;
  const minor = parseAmountInput(text);
  return minor !== null && transactionAmountSchema.safeParse(minor).success ? minor : null;
}

/**
 * Parse a statement balance, which may be negative (an overdrawn account, an overpaid card):
 * a leading "-" or "−" negates `parseAmountInput`. Empty input is not an amount. Returns the
 * minor-unit string, or null when it isn't a valid amount of at most 15 digits.
 */
export function parseStatementBalance(text: string): string | null {
  const trimmed = text.trim();
  const negative = /^[-−]/.test(trimmed);
  const rest = negative ? trimmed.slice(1).trim() : trimmed;
  if (!rest) return null;
  const minor = parseAmountInput(rest);
  if (minor === null) return null;
  const signed = negative && minor !== '0' ? `-${minor}` : minor;
  return statementBalanceSchema.safeParse(signed).success ? signed : null;
}

const COMPACT_UNITS: { size: bigint; en: string; bn: string }[] = [
  { size: 10_000_000n, en: ' Cr', bn: ' কোটি' },
  { size: 100_000n, en: ' L', bn: ' লাখ' },
  { size: 1_000n, en: 'K', bn: ' হাজার' },
];

/**
 * A short label for chart axes in Bangladeshi units: "৳1.5 L" (lakh), "৳2 Cr" (crore), "৳12K".
 * Display only, never an amount to rely on: whole taka (poisha truncated toward zero), then one
 * decimal rounded half up, in exact integer arithmetic.
 */
export function compactBdt(minor: string, locale: Locale): string {
  const value = BigInt(minor);
  const sign = value < 0n ? '−' : '';
  const taka = (value < 0n ? -value : value) / 100n;
  const unit = COMPACT_UNITS.find((u) => taka >= u.size);
  let text: string;
  if (!unit) {
    text = taka.toString();
  } else {
    const tenths = (taka * 20n + unit.size) / (2n * unit.size);
    const whole = tenths / 10n;
    const fraction = tenths % 10n;
    text = `${whole}${fraction === 0n ? '' : `.${fraction}`}${unit[locale]}`;
  }
  return `${sign}৳${localizeDigits(text, locale)}`;
}
