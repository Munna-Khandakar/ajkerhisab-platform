import { describe, expect, it } from 'vitest';
import {
  amountInputValue,
  formatBdt,
  parseAmountInput,
  parseStatementBalance,
  parseTransactionAmount,
} from './money';

describe('money helpers', () => {
  it('parses English and Bangla input exactly, never via floats', () => {
    expect(parseAmountInput('1,250.50')).toBe('125050');
    expect(parseAmountInput('১২৫০.৫')).toBe('125050');
    expect(parseAmountInput('৳ 500')).toBe('50000');
    expect(parseAmountInput('')).toBe('0');
    expect(parseAmountInput('90071992547409.93')).toBe('9007199254740993');
  });

  it('rejects negative, malformed and over-precise amounts', () => {
    for (const bad of ['-5', 'abc', '1.234', '1..2']) expect(parseAmountInput(bad)).toBeNull();
  });

  it('formats with lakh grouping in either language', () => {
    expect(formatBdt('123456750', 'en')).toBe('৳12,34,567.50');
    expect(formatBdt('-450000', 'bn')).toBe('−৳৪,৫০০.০০');
  });

  it('round-trips amounts for editable fields', () => {
    expect(amountInputValue('125050')).toBe('1250.50');
    expect(amountInputValue('50000')).toBe('500');
    // Bangla digits on Bangla pages, and they parse back exactly.
    expect(amountInputValue('125050', 'bn')).toBe('১২৫০.৫০');
    expect(parseAmountInput(amountInputValue('125050', 'bn'))).toBe('125050');
  });

  it('accepts transaction amounts above zero up to ৳1,000,000,000.00 only', () => {
    expect(parseTransactionAmount('১,২৫০.৫০')).toBe('125050');
    expect(parseTransactionAmount('0.01')).toBe('1');
    expect(parseTransactionAmount('1,000,000,000')).toBe('100000000000');
    for (const bad of ['', '0', '0.00', '1,000,000,000.01', '12.345', '-5', 'abc']) {
      expect(parseTransactionAmount(bad)).toBeNull();
    }
  });

  it('parses statement balances, including zero and negatives, up to 15 digits', () => {
    expect(parseStatementBalance('৳ ১,২৫০.৫০')).toBe('125050');
    expect(parseStatementBalance('0')).toBe('0');
    expect(parseStatementBalance('-500')).toBe('-50000');
    expect(parseStatementBalance('− 12.5')).toBe('-1250');
    expect(parseStatementBalance('-0')).toBe('0');
    expect(parseStatementBalance('9,999,999,999,999.99')).toBe('999999999999999');
    for (const bad of ['', '-', '10,000,000,000,000', '12.345', '--5', 'abc', '5-']) {
      expect(parseStatementBalance(bad)).toBeNull();
    }
  });
});
