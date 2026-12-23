import { toLatinDigits } from '@ajkerhisab/i18n';
import { currencies, DEFAULT_CURRENCY, type CurrencyCode } from './currency.js';
import { MoneyParseError } from './errors.js';
import { money, type Money } from './money.js';

/**
 * Parse a user-entered major-unit amount ("1,250.50", "১,২৫০.৫০", "৳ 500", "৫০০ টাকা", "-20",
 * or a displayed "−৳১,২৫০.০০") exactly. Bangla or Latin digits; the currency as ৳, Tk, BDT or
 * taka before the number, or Tk, BDT, taka or টাকা after it; a sign as "-" or the minus sign.
 * Rejects more fractional digits than the currency allows instead of silently rounding.
 * Commas must group thousands the lakh way (12,34,567) or the Western way (1,234,567): a
 * mistyped decimal comma such as "12,50" is refused, never read as 1,250.
 */
export function parseMoney(input: string, currency: CurrencyCode = DEFAULT_CURRENCY): Money {
  const { minorUnits, symbol } = currencies[currency];
  // U+2212 is how amounts are displayed (formatMoney), so a copied amount parses back.
  let s = toLatinDigits(input)
    .trim()
    .replace(/\u2212/g, '-');
  let sign = /^[+-]/.exec(s)?.[0];
  if (sign) s = s.slice(1).trim();
  s = s
    .replace(new RegExp(`^${symbol}\\s*`), '')
    .replace(/^(tk\.?|bdt|taka)\s*/i, '')
    .replace(/\s*(tk\.?|bdt|taka|টাকা)$/i, '')
    .trim();
  if (!sign && /^[+-]/.test(s)) {
    sign = s[0];
    s = s.slice(1).trim();
  }
  const match = /^(\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.exec(s);
  if (!match) throw new MoneyParseError(`Not a valid amount: "${input}"`);
  const [, intPart = '', fraction = ''] = match;
  if (fraction.length > minorUnits) {
    throw new MoneyParseError(`At most ${minorUnits} decimal places are allowed: "${input}"`);
  }
  const digits = intPart.replace(/,/g, '') + fraction.padEnd(minorUnits, '0');
  const minor = BigInt(digits);
  return money(sign === '-' ? -minor : minor, currency);
}

export type SafeParseResult = { success: true; data: Money } | { success: false; error: string };

export function safeParseMoney(
  input: string,
  currency: CurrencyCode = DEFAULT_CURRENCY,
): SafeParseResult {
  try {
    return { success: true, data: parseMoney(input, currency) };
  } catch (e) {
    if (e instanceof MoneyParseError) return { success: false, error: e.message };
    throw e;
  }
}
