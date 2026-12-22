import { describe, expect, it } from 'vitest';
import { compactBdt } from './money';
import { defaultPeriod, periodRange, shiftMonth, yearOf, yearOptions } from './report-period';

describe('report periods', () => {
  const now = '2026-12';

  it('covers the last 12 months by default', () => {
    expect(periodRange(defaultPeriod(now), now)).toEqual({ from: '2026-01', to: '2026-12' });
    expect(periodRange(defaultPeriod('2026-03'), '2026-03')).toEqual({
      from: '2025-04',
      to: '2026-03',
    });
  });

  it('covers calendar and fiscal years, never past this month', () => {
    const year = (y: number, basis: 'calendar' | 'fiscal') =>
      periodRange({ view: 'year', month: now, year: y, basis }, now);
    expect(year(2025, 'calendar')).toEqual({ from: '2025-01', to: '2025-12' });
    expect(year(2025, 'fiscal')).toEqual({ from: '2025-07', to: '2026-06' });
    expect(year(2026, 'fiscal')).toEqual({ from: '2026-07', to: '2026-12' });
    expect(
      periodRange({ view: 'month', month: '2027-02', year: 2026, basis: 'calendar' }, now),
    ).toEqual({
      from: '2026-12',
      to: '2026-12',
    });
  });

  it('names a fiscal year by the year it starts in', () => {
    expect(yearOf('2026-06', 'fiscal')).toBe(2025);
    expect(yearOf('2026-07', 'fiscal')).toBe(2026);
    expect(yearOf('2026-06', 'calendar')).toBe(2026);
  });

  it('offers years from the first record to now', () => {
    expect(yearOptions('2024-03', now, 'calendar')).toEqual([2026, 2025, 2024]);
    expect(yearOptions('2024-03', now, 'fiscal')).toEqual([2026, 2025, 2024, 2023]);
    expect(yearOptions(null, now, 'calendar')).toEqual([2026]);
  });

  it('shifts months across years', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2025-12', 13)).toBe('2027-01');
  });
});

describe('compactBdt', () => {
  it('uses thousand, lakh and crore, rounding half up', () => {
    expect(compactBdt('0', 'en')).toBe('৳0');
    expect(compactBdt('99999', 'en')).toBe('৳999');
    expect(compactBdt('1250000', 'en')).toBe('৳12.5K');
    expect(compactBdt('15000000', 'en')).toBe('৳1.5 L');
    expect(compactBdt('12345678900', 'en')).toBe('৳12.3 Cr');
    expect(compactBdt('-20000000', 'en')).toBe('−৳2 L');
    expect(compactBdt('15000000', 'bn')).toBe('৳১.৫ লাখ');
  });
});
