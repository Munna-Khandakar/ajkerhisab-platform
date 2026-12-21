import { toBanglaDigits, groupSouthAsian } from './digits.js';
import { DEFAULT_TIME_ZONE, intlLocale, type Locale } from './locales.js';

/** Localize ASCII digits for display in the given locale. */
export function localizeDigits(text: string, locale: Locale): string {
  return locale === 'bn' ? toBanglaDigits(text) : text;
}

/**
 * Format an integer with South Asian grouping (e.g. 12,34,567), with Bangla digits for `bn`.
 * Deterministic: does not depend on the runtime's ICU data.
 */
export function formatInteger(value: bigint | number, locale: Locale): string {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new RangeError(`formatInteger expects a safe integer, got ${value}`);
  }
  const n = BigInt(value);
  const negative = n < 0n;
  const grouped = groupSouthAsian((negative ? -n : n).toString());
  return localizeDigits(`${negative ? '-' : ''}${grouped}`, locale);
}

export interface FormatDateOptions {
  dateStyle?: 'full' | 'long' | 'medium' | 'short';
  timeStyle?: 'full' | 'long' | 'medium' | 'short';
  timeZone?: string;
}

/** Format an instant for display. Defaults to Asia/Dhaka regardless of the viewer's machine zone. */
export function formatDate(date: Date, locale: Locale, options: FormatDateOptions = {}): string {
  const { timeZone = DEFAULT_TIME_ZONE, dateStyle = 'medium', timeStyle } = options;
  return new Intl.DateTimeFormat(intlLocale[locale], { timeZone, dateStyle, timeStyle }).format(
    date,
  );
}

/** A calendar month (YYYY-MM) for display: "December 2026", "ডিসেম্বর ২০২৬". */
export function formatMonth(month: string, locale: Locale): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat(intlLocale[locale], {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 15)));
}

/**
 * The calendar date (YYYY-MM-DD) of an instant in Asia/Dhaka.
 * Use this, not `toISOString().slice(0, 10)`, which returns the UTC date.
 */
export function toDhakaDateString(date: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
