import { formatInteger, localizeDigits, type Locale } from '@ajkerhisab/i18n';
import { currencies } from './currency.js';
import { toParts, type Money } from './money.js';

export interface FormatMoneyOptions {
  locale?: Locale;
  /** Show the currency symbol (default true). */
  symbol?: boolean;
  /** Hide ".00" for whole amounts (default false). */
  trimZeroFraction?: boolean;
}

/**
 * Format for display, e.g. "৳12,34,567.50" or "−৳১,২৫০.০০". Negatives use the minus sign (U+2212),
 * which screen readers say as "minus" (FR-L10N-003). Never parse the result back.
 */
export function formatMoney(a: Money, options: FormatMoneyOptions = {}): string {
  const { locale = 'en', symbol = true, trimZeroFraction = false } = options;
  const { symbol: sym } = currencies[a.currency];
  const minorUnits: number = currencies[a.currency].minorUnits;
  const { negative, major, minor } = toParts(a);
  const fraction =
    minorUnits === 0 || (trimZeroFraction && minor === 0n)
      ? ''
      : '.' + localizeDigits(minor.toString().padStart(minorUnits, '0'), locale);
  return `${negative ? '−' : ''}${symbol ? sym : ''}${formatInteger(major, locale)}${fraction}`;
}
