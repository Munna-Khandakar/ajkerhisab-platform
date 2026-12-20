import { describe, expect, it } from 'vitest';
import {
  banglaMessages,
  englishMessages,
  formatInteger,
  groupSouthAsian,
  isLocale,
  t,
  toBanglaDigits,
  toDhakaDateString,
  toLatinDigits,
} from './index.js';

describe('digits', () => {
  it('round-trips Bangla and Latin digits', () => {
    expect(toBanglaDigits('1,250.50')).toBe('১,২৫০.৫০');
    expect(toLatinDigits('১,২৫০.৫০')).toBe('1,250.50');
    expect(toLatinDigits(toBanglaDigits('0123456789'))).toBe('0123456789');
  });

  it('groups digits in the South Asian style', () => {
    expect(groupSouthAsian('0')).toBe('0');
    expect(groupSouthAsian('999')).toBe('999');
    expect(groupSouthAsian('1000')).toBe('1,000');
    expect(groupSouthAsian('100000')).toBe('1,00,000');
    expect(groupSouthAsian('12345678')).toBe('1,23,45,678');
    expect(() => groupSouthAsian('-1')).toThrow(TypeError);
  });
});

describe('formatInteger', () => {
  it('formats with lakh grouping and localized digits', () => {
    expect(formatInteger(1234567n, 'en')).toBe('12,34,567');
    expect(formatInteger(-1234567, 'bn')).toBe('-১২,৩৪,৫৬৭');
  });
  it('rejects unsafe numbers', () => {
    expect(() => formatInteger(0.5, 'en')).toThrow(RangeError);
  });
});

describe('dates', () => {
  it('uses the Asia/Dhaka calendar date, not UTC', () => {
    // 2026-06-30T20:00Z is already 1 July 02:00 in Dhaka (UTC+6) — a new income year.
    expect(toDhakaDateString(new Date('2026-06-30T20:00:00Z'))).toBe('2026-07-01');
    expect(toDhakaDateString(new Date('2026-06-30T17:59:59Z'))).toBe('2026-06-30');
  });
});

describe('messages', () => {
  it('has a Bangla translation for every English key', () => {
    expect(Object.keys(banglaMessages).sort()).toEqual(Object.keys(englishMessages).sort());
  });
  it('translates', () => {
    expect(t('bn', 'brand.tagline')).toBe('আজকের হিসাব, আগামীর সঞ্চয়।');
    expect(isLocale('bn')).toBe(true);
    expect(isLocale('fr')).toBe(false);
  });
});
