import { CurrencyMismatchError, MoneyError } from './errors.js';
import { currencies, DEFAULT_CURRENCY, isCurrencyCode, type CurrencyCode } from './currency.js';
import { divRound, type RoundingMode } from './rounding.js';

/**
 * An exact amount of money in integer minor units (poisha for BDT).
 * Authoritative balances must only ever be computed with these functions — never with
 * JavaScript `number` floating-point arithmetic.
 */
export interface Money {
  readonly minor: bigint;
  readonly currency: CurrencyCode;
}

const MINOR_STRING = /^-?(0|[1-9]\d*)$/;

/** Create money from integer minor units. Accepts a bigint, a safe integer or an integer string. */
export function money(
  minor: bigint | number | string,
  currency: CurrencyCode = DEFAULT_CURRENCY,
): Money {
  if (!isCurrencyCode(currency)) throw new MoneyError(`Unsupported currency: ${String(currency)}`);
  let value: bigint;
  if (typeof minor === 'bigint') value = minor;
  else if (typeof minor === 'number') {
    if (!Number.isSafeInteger(minor))
      throw new MoneyError(`Minor units must be a safe integer, got ${minor}`);
    value = BigInt(minor);
  } else {
    if (!MINOR_STRING.test(minor)) throw new MoneyError(`Invalid minor-unit string: "${minor}"`);
    value = BigInt(minor);
  }
  return Object.freeze({ minor: value, currency });
}

export const zero = (currency: CurrencyCode = DEFAULT_CURRENCY): Money => money(0n, currency);

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.minor + b.minor, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.minor - b.minor, a.currency);
}

export function negate(a: Money): Money {
  return money(-a.minor, a.currency);
}

export function abs(a: Money): Money {
  return a.minor < 0n ? negate(a) : a;
}

/** Sum a list; an empty list needs an explicit currency. */
export function sum(items: readonly Money[], currency: CurrencyCode = DEFAULT_CURRENCY): Money {
  return items.reduce((acc, m) => add(acc, m), zero(items[0]?.currency ?? currency));
}

export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b);
  return a.minor < b.minor ? -1 : a.minor > b.minor ? 1 : 0;
}

export const equals = (a: Money, b: Money): boolean =>
  a.currency === b.currency && a.minor === b.minor;
export const isZero = (a: Money): boolean => a.minor === 0n;
export const isNegative = (a: Money): boolean => a.minor < 0n;
export const isPositive = (a: Money): boolean => a.minor > 0n;

/** Multiply by an integer factor (e.g. a quantity). */
export function multiply(a: Money, factor: bigint): Money {
  return money(a.minor * factor, a.currency);
}

/**
 * Multiply by an exact ratio `numerator / denominator` and round once.
 * Express percentages as ratios, e.g. 12.5 % = 125n / 1000n — never as a float.
 */
export function multiplyRatio(
  a: Money,
  numerator: bigint,
  denominator: bigint,
  mode: RoundingMode = 'half-even',
): Money {
  return money(divRound(a.minor * numerator, denominator, mode), a.currency);
}

/**
 * Split an amount by integer weights so the parts always sum exactly to the original
 * (largest-remainder method; ties go to earlier parts). Used for splits and instalments.
 */
export function allocate(a: Money, weights: readonly bigint[]): Money[] {
  if (weights.length === 0) throw new MoneyError('allocate needs at least one weight');
  if (weights.some((w) => w < 0n)) throw new MoneyError('allocate weights must be non-negative');
  const total = weights.reduce((s, w) => s + w, 0n);
  if (total === 0n) throw new MoneyError('allocate weights must not all be zero');

  const sign = a.minor < 0n ? -1n : 1n;
  const amount = a.minor * sign;
  const parts = weights.map((w) => (amount * w) / total);
  const remainders = weights.map((w, i) => ({ i, r: (amount * w) % total }));
  let leftover = amount - parts.reduce((s, p) => s + p, 0n);
  remainders.sort((x, y) => (y.r > x.r ? 1 : y.r < x.r ? -1 : x.i - y.i));
  for (const { i } of remainders) {
    if (leftover === 0n) break;
    parts[i] = (parts[i] ?? 0n) + 1n;
    leftover -= 1n;
  }
  return parts.map((p) => money(p * sign, a.currency));
}

/** Serialize for JSON/API transport: an integer string of minor units (e.g. "125050"). */
export function toMinorString(a: Money): string {
  return a.minor.toString();
}

export function fromMinorString(value: string, currency: CurrencyCode = DEFAULT_CURRENCY): Money {
  return money(value, currency);
}

/** Major/minor parts, e.g. ৳1,250.50 → { negative: false, major: 1250n, minor: 50n }. */
export function toParts(a: Money): { negative: boolean; major: bigint; minor: bigint } {
  const factor = 10n ** BigInt(currencies[a.currency].minorUnits);
  const value = a.minor < 0n ? -a.minor : a.minor;
  return { negative: a.minor < 0n, major: value / factor, minor: value % factor };
}
