import { describe, expect, it } from 'vitest';
import {
  banglaMessages,
  BRAND_SLOGAN,
  englishMessages,
  formatInteger,
  formatMonth,
  groupSouthAsian,
  isLocale,
  isMessageKey,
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

  it('names a calendar month in either language', () => {
    expect(formatMonth('2026-12', 'en')).toBe('December 2026');
    expect(formatMonth('2027-01', 'en')).toBe('January 2027');
    expect(formatMonth('2026-12', 'bn')).toMatch(/^ডিসেম্বর/);
    expect(formatMonth('2026-12', 'bn')).toContain('২০২৬');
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
  it('fills placeholders, localizing numbers but not strings', () => {
    expect(t('en', 'onboarding.step', { current: 1, total: 3 })).toBe('Step 1 of 3');
    expect(t('bn', 'onboarding.step', { current: 1, total: 3 })).toBe('ধাপ ১ / ৩');
    expect(t('bn', 'auth.checkEmailBody', { email: 'a1@example.test' })).toContain(
      'a1@example.test',
    );
    expect(t('en', 'onboarding.step')).toBe('Step {current} of {total}');
  });
  it('keeps the same placeholders in both languages', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(englishMessages) as (keyof typeof englishMessages)[]) {
      expect(names(banglaMessages[key]), key).toEqual(names(englishMessages[key]));
    }
  });
  it('never leaves a message empty', () => {
    for (const messages of [englishMessages, banglaMessages]) {
      expect(Object.entries(messages).filter(([, v]) => !v.trim())).toEqual([]);
    }
  });
  it('translates every message, apart from names and formats that are the same in Bangla', () => {
    // A new entry here needs a reason: anything a person reads should be in Bangla.
    const sameInBothLanguages = [
      'auth.emailPlaceholder', // an example address
      'settings.method.google', // a brand name
      'reports.period.range', // "{from} – {to}"
      'transactions.detail.version', // "{date} · {amount} · {category}"
    ];
    const keys = Object.keys(englishMessages) as (keyof typeof englishMessages)[];
    expect(keys.filter((k) => banglaMessages[k] === englishMessages[k]).sort()).toEqual(
      sameInBothLanguages.sort(),
    );
  });
  it('keeps the brand slogan constant in step with the catalogue', () => {
    expect(BRAND_SLOGAN).toBe(banglaMessages['brand.tagline']);
  });
  it('recognises message keys', () => {
    expect(isMessageKey('nav.dashboard')).toBe(true);
    expect(isMessageKey('constructor')).toBe(false);
  });
});
