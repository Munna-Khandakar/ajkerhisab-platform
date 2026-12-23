import { describe, expect, it } from 'vitest';
import { monthsBetween, paceCheck, paceWindow, savingsPlan, windowNet } from './savings-plan';

describe('savings plan', () => {
  const today = '2026-12-22';

  it('counts this month and rounds the monthly amount up, like savings goals', () => {
    // ৳1,00,000 by March 2027: December, January, February, March.
    expect(
      savingsPlan({ target: '10000000', saved: '0', targetDate: '2027-03-01', today }),
    ).toEqual({ ok: true, months: 4, remaining: '10000000', monthly: '2500000' });
    // ৳1,000.00 over 3 months is ৳333.34, so 3 payments always reach it.
    const plan = savingsPlan({ target: '100000', saved: '0', targetDate: '2027-02-28', today });
    expect(plan).toMatchObject({ months: 3, monthly: '33334' });
  });

  it('starts from what is saved, never below zero and never past the target', () => {
    expect(
      savingsPlan({ target: '100000', saved: '40000', targetDate: '2026-12-31', today }),
    ).toMatchObject({ months: 1, remaining: '60000', monthly: '60000' });
    // An overdrawn account counts as nothing saved.
    expect(
      savingsPlan({ target: '100000', saved: '-5000', targetDate: '2026-12-31', today }),
    ).toMatchObject({ remaining: '100000' });
    expect(
      savingsPlan({ target: '100000', saved: '250000', targetDate: '2027-06-01', today }),
    ).toMatchObject({ remaining: '0', monthly: '0' });
  });

  it('refuses a past date or a plan longer than 50 years', () => {
    expect(savingsPlan({ target: '1', saved: '0', targetDate: '2026-12-21', today })).toEqual({
      ok: false,
      problem: 'past_date',
    });
    expect(savingsPlan({ target: '1', saved: '0', targetDate: '2076-11-30', today })).toMatchObject(
      {
        ok: true,
        months: 600,
      },
    );
    expect(savingsPlan({ target: '1', saved: '0', targetDate: '2076-12-01', today })).toEqual({
      ok: false,
      problem: 'too_far',
    });
  });

  it('counts months between YYYY-MM values', () => {
    expect(monthsBetween('2026-12', '2027-03')).toBe(3);
    expect(monthsBetween('2026-12', '2026-11')).toBe(-1);
  });
});

describe('pace window', () => {
  it('uses the last three full months', () => {
    expect(paceWindow('2025-06', '2026-12')).toEqual({ from: '2026-09', to: '2026-11', months: 3 });
  });
  it('skips the partial month of the first entry', () => {
    expect(paceWindow('2026-10', '2026-12')).toEqual({ from: '2026-11', to: '2026-11', months: 1 });
  });
  it('has nothing to compare before the first full month', () => {
    expect(paceWindow('2026-11', '2026-12')).toBeNull();
    expect(paceWindow('2026-12', '2026-12')).toBeNull();
    expect(paceWindow(null, '2026-12')).toBeNull();
  });
});

describe('window net', () => {
  const months = [
    { month: '2026-09', net: '1000' },
    { month: '2026-10', net: '-250' },
    { month: '2026-11', net: '500' },
  ];
  it('adds income minus expenses over the window', () => {
    expect(windowNet({ firstActivityMonth: '2025-01', months }, '2026-12')).toEqual({
      totalNet: '1250',
      months: 3,
    });
    // Started in September: only October and November are full months.
    expect(windowNet({ firstActivityMonth: '2026-09', months }, '2026-12')).toEqual({
      totalNet: '250',
      months: 2,
    });
    expect(windowNet({ firstActivityMonth: '2026-11', months }, '2026-12')).toBeNull();
  });
});

describe('pace check', () => {
  const base = { windowMonths: 3, thisMonth: '2026-12' };

  it('averages income minus expenses, rounding down, and finds the gap', () => {
    // ৳30,000.01 over 3 months is ৳10,000.003… → ৳10,000.00.
    expect(
      paceCheck({ ...base, totalNet: '3000001', monthly: '1500000', remaining: '6000000' }),
    ).toEqual({ average: '1000000', shortfall: '500000', reachMonth: '2027-05' });
  });

  it('reaches the target in the target month when the average equals the plan', () => {
    // 4 months from December at ৳25,000 → March.
    expect(
      paceCheck({ ...base, totalNet: '7500000', monthly: '2500000', remaining: '10000000' }),
    ).toEqual({ average: '2500000', shortfall: null, reachMonth: '2027-03' });
  });

  it('gives no estimate when spending outruns income, and floors negatives', () => {
    expect(paceCheck({ ...base, totalNet: '-100', monthly: '1000', remaining: '5000' })).toEqual({
      average: '-34',
      shortfall: '1034',
      reachMonth: null,
    });
  });

  it('has nothing left to estimate once the target is covered', () => {
    expect(paceCheck({ ...base, totalNet: '300', monthly: '0', remaining: '0' })).toEqual({
      average: '100',
      shortfall: null,
      reachMonth: null,
    });
  });
});
