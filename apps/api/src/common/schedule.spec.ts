import {
  occurrencesBetween,
  anchorOf,
  dueCount,
  firstOnOrAfter,
  nextOccurrence,
  upcoming,
  type Schedule,
} from './schedule.js';

const monthly = (anchorDay: number, interval = 1): Schedule => ({
  frequency: 'monthly',
  interval,
  anchorDay,
});

describe('recurring schedule', () => {
  it('keeps a month-end anchor (FR-REC-002)', () => {
    expect(upcoming('2027-01-31', monthly(31), 5)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
    ]);
    expect(upcoming('2028-01-30', monthly(30), 3)).toEqual([
      '2028-01-30',
      '2028-02-29',
      '2028-03-30',
    ]);
    expect(nextOccurrence('2026-12-15', monthly(15))).toBe('2027-01-15');
    expect(nextOccurrence('2026-11-30', monthly(30, 3))).toBe('2027-02-28');
  });

  it('steps weeks and years, keeping 29 February in leap years', () => {
    expect(nextOccurrence('2026-12-29', { frequency: 'weekly', interval: 1, anchorDay: 29 })).toBe(
      '2027-01-05',
    );
    expect(nextOccurrence('2026-12-29', { frequency: 'weekly', interval: 2, anchorDay: 29 })).toBe(
      '2027-01-12',
    );
    const yearly: Schedule = { frequency: 'yearly', interval: 1, anchorDay: 29 };
    expect(upcoming('2028-02-29', yearly, 5)).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });

  it('finds the first date on or after a day, and counts due dates up to a cap', () => {
    expect(firstOnOrAfter('2026-08-31', '2026-12-22', monthly(31))).toBe('2026-12-31');
    expect(firstOnOrAfter('2026-08-31', '2026-11-30', monthly(31))).toBe('2026-11-30');
    expect(firstOnOrAfter('2027-01-01', '2026-12-22', monthly(1))).toBe('2027-01-01');
    expect(dueCount('2026-09-30', '2026-12-22', monthly(30), 12)).toBe(3);
    expect(dueCount('2026-12-23', '2026-12-22', monthly(23), 12)).toBe(0);
    expect(
      dueCount('2025-12-22', '2026-12-22', { frequency: 'weekly', interval: 1, anchorDay: 22 }, 12),
    ).toBe(12);
    expect(anchorOf('2027-01-31')).toBe(31);
  });

  it('lists the scheduled dates after one day, up to another', () => {
    // Monthly on the 25th, last recorded through November: December–June remain.
    expect(occurrencesBetween('2026-12-25', '2026-12-22', '2027-06-30', monthly(25))).toEqual([
      '2026-12-25',
      '2027-01-25',
      '2027-02-25',
      '2027-03-25',
      '2027-04-25',
      '2027-05-25',
      '2027-06-25',
    ]);
    // Overdue dates (on or before today) are due, not projected.
    expect(occurrencesBetween('2026-10-01', '2026-12-22', '2027-02-28', monthly(1))).toEqual([
      '2027-01-01',
      '2027-02-01',
    ]);
    // Today itself counts as due, and nothing after the end date.
    expect(occurrencesBetween('2026-12-22', '2026-12-22', '2027-01-21', monthly(22))).toEqual([]);
    expect(
      occurrencesBetween('2026-12-23', '2026-12-22', '2027-01-06', {
        frequency: 'weekly',
        interval: 1,
        anchorDay: 23,
      }),
    ).toEqual(['2026-12-23', '2026-12-30', '2027-01-06']);
  });
});
