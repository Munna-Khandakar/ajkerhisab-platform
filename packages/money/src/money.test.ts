import { describe, expect, it } from 'vitest';
import {
  add,
  allocate,
  CurrencyMismatchError,
  divRound,
  formatMoney,
  fromMinorString,
  money,
  MoneyError,
  MoneyParseError,
  multiplyRatio,
  parseMoney,
  safeParseMoney,
  subtract,
  sum,
  toMinorString,
  type CurrencyCode,
} from './index.js';

describe('money construction', () => {
  it('stores integer minor units', () => {
    expect(money(125050).minor).toBe(125050n);
    expect(money('-99').minor).toBe(-99n);
    expect(money(1n).currency).toBe('BDT');
  });
  it('rejects non-integers and unknown currencies', () => {
    expect(() => money(10.5)).toThrow(MoneyError);
    expect(() => money('1.5')).toThrow(MoneyError);
    expect(() => money('007')).toThrow(MoneyError);
    expect(() => money(1, 'USD' as CurrencyCode)).toThrow(MoneyError);
  });
});

describe('arithmetic is exact', () => {
  it('avoids floating point error (0.1 + 0.2)', () => {
    expect(add(parseMoney('0.10'), parseMoney('0.20')).minor).toBe(30n);
  });
  it('handles amounts beyond Number.MAX_SAFE_INTEGER', () => {
    const big = money(9_007_199_254_740_993n);
    expect(add(big, money(1)).minor).toBe(9_007_199_254_740_994n);
  });
  it('sums and subtracts', () => {
    expect(sum([money(100), money(250), money(-50)]).minor).toBe(300n);
    expect(sum([]).minor).toBe(0n);
    expect(subtract(money(100), money(250)).minor).toBe(-150n);
  });
  it('refuses to mix currencies', () => {
    const fake = { minor: 1n, currency: 'USD' } as unknown as ReturnType<typeof money>;
    expect(() => add(money(1), fake)).toThrow(CurrencyMismatchError);
  });
});

describe('rounding', () => {
  it.each([
    [5n, 2n, 'half-even', 2n],
    [7n, 2n, 'half-even', 4n],
    [-5n, 2n, 'half-even', -2n],
    [5n, 2n, 'half-up', 3n],
    [-5n, 2n, 'half-up', -3n],
    [7n, 3n, 'floor', 2n],
    [-7n, 3n, 'floor', -3n],
    [7n, 3n, 'ceil', 3n],
    [-7n, 3n, 'ceil', -2n],
    [-7n, 3n, 'trunc', -2n],
    [6n, 3n, 'half-even', 2n],
  ] as const)('divRound(%s, %s, %s) = %s', (n, d, mode, expected) => {
    expect(divRound(n, d, mode)).toBe(expected);
  });
  it('rejects division by zero', () => {
    expect(() => divRound(1n, 0n, 'trunc')).toThrow(RangeError);
  });
  it('applies exact ratios', () => {
    // 12.5 % of ৳10.01 = 125.125 poisha → 125 (half-even)
    expect(multiplyRatio(money(1001), 125n, 1000n).minor).toBe(125n);
  });
});

describe('allocate', () => {
  it('splits so parts always sum to the whole', () => {
    const parts = allocate(money(100), [1n, 1n, 1n]);
    expect(parts.map((p) => p.minor)).toEqual([34n, 33n, 33n]);
    expect(sum(parts).minor).toBe(100n);
  });
  it('handles negatives and weights', () => {
    const parts = allocate(money(-1001), [3n, 7n]);
    expect(parts.map((p) => p.minor)).toEqual([-300n, -701n]);
  });
  it('validates weights', () => {
    expect(() => allocate(money(1), [])).toThrow(MoneyError);
    expect(() => allocate(money(1), [0n])).toThrow(MoneyError);
  });
});

describe('parseMoney', () => {
  it.each([
    ['1,250.50', 125050n],
    ['১,২৫০.৫০', 125050n],
    ['৳ 500', 50000n],
    ['Tk 12', 1200n],
    ['1,00,000', 10000000n],
    ['-20.5', -2050n],
    ['0.01', 1n],
    ['৫০০ টাকা', 50000n],
    ['500 tk', 50000n],
    ['Taka 75', 7500n],
    ['−৳১,২৫০.০০', -125000n], // as formatMoney displays it
    ['-Tk 20', -2000n],
    ['৳ -500', -50000n],
    ['1,234,567.89', 123456789n], // Western grouping
    ['12,34,567.89', 123456789n], // lakh grouping
    ['1,000', 100000n],
    ['১,০০,০০০', 10000000n],
  ])('parses %s', (input, expected) => {
    expect(parseMoney(input).minor).toBe(expected);
  });
  it('parses back exactly what formatMoney displays, in both languages', () => {
    const values = [0n, 1n, 99n, 100n, 125050n, 10000000n, 123456789012345n];
    for (const minor of [...values, ...values.map((v) => -v)]) {
      for (const locale of ['en', 'bn'] as const) {
        expect(parseMoney(formatMoney(money(minor), { locale })).minor).toBe(minor);
      }
    }
  });
  it.each([
    ...['', 'abc', '1.234', '1..2', '12,3', '1e3', 'NaN', '--5', '5-', 'টাকা', '৳', '-'],
    // A decimal comma or mixed grouping is refused, never read as a 100× amount.
    ...['12,50', '1,25', '1,234,56', '1,000,00', '1,00,0000', ',500', '500,'],
    // The taka sign goes before the number.
    ...['5৳00', '500৳'],
  ])('rejects %s', (input) => {
    expect(() => parseMoney(input)).toThrow(MoneyParseError);
    expect(safeParseMoney(input).success).toBe(false);
  });
});

describe('serialization and formatting', () => {
  it('round-trips minor strings', () => {
    expect(toMinorString(fromMinorString('-123456'))).toBe('-123456');
  });
  it('formats in English and Bangla', () => {
    expect(formatMoney(money(123456750))).toBe('৳12,34,567.50');
    expect(formatMoney(money(-125000), { locale: 'bn' })).toBe('−৳১,২৫০.০০');
    expect(formatMoney(money(500000), { trimZeroFraction: true })).toBe('৳5,000');
    expect(formatMoney(money(5), { symbol: false })).toBe('0.05');
  });
});
