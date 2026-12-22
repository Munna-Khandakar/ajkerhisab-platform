import { addDays } from './dates.js';

/** Weekly, monthly or yearly (a one-time bill has no schedule). */
type Frequency = 'weekly' | 'monthly' | 'yearly';

/** Pure schedule arithmetic on YYYY-MM-DD calendar dates (no time zones, no clocks). */

export interface Schedule {
  frequency: Frequency;
  interval: number;
  /** Day of month monthly and yearly schedules return to (1–31). */
  anchorDay: number;
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The same anchor day `months` months later, clamped to the month's last day. */
function addMonthsAnchored(date: string, months: number, anchorDay: number): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const day = Math.min(anchorDay, daysIn(year, month));
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The occurrence after `date` (FR-REC-002: 31 Jan → 28 Feb → 31 Mar). */
export function nextOccurrence(date: string, s: Schedule): string {
  switch (s.frequency) {
    case 'weekly':
      return addDays(date, 7 * s.interval);
    case 'monthly':
      return addMonthsAnchored(date, s.interval, s.anchorDay);
    case 'yearly':
      return addMonthsAnchored(date, 12 * s.interval, s.anchorDay);
  }
}

/** Guard against runaway loops; a weekly schedule over the allowed 3-year span is ~160 steps. */
const MAX_STEPS = 2000;

/** The first scheduled date on or after `target`, stepping from `from`. */
export function firstOnOrAfter(from: string, target: string, s: Schedule): string {
  let date = from;
  for (let i = 0; date < target; i++) {
    if (i >= MAX_STEPS) throw new RangeError('Schedule too far behind');
    date = nextOccurrence(date, s);
  }
  return date;
}

/** How many scheduled dates from `from` are on or before `today`, counting at most `cap`. */
export function dueCount(from: string, today: string, s: Schedule, cap: number): number {
  let count = 0;
  for (let date = from; date <= today && count < cap; date = nextOccurrence(date, s)) count++;
  return count;
}

/** `n` scheduled dates starting with `from`. */
export function upcoming(from: string, s: Schedule, n: number): string[] {
  const dates = [from];
  while (dates.length < n) dates.push(nextOccurrence(dates.at(-1)!, s));
  return dates;
}

/**
 * Scheduled dates after `after` and on or before `until`, stepping from `from` (the oldest
 * date not yet recorded). Dates on or before `after` (already due) are left out.
 */
export function occurrencesBetween(
  from: string,
  after: string,
  until: string,
  s: Schedule,
): string[] {
  const dates: string[] = [];
  let date = firstOnOrAfter(from, addDays(after, 1), s);
  for (let i = 0; date <= until; i++) {
    if (i >= MAX_STEPS) throw new RangeError('Too many scheduled dates');
    dates.push(date);
    date = nextOccurrence(date, s);
  }
  return dates;
}

/** The anchor a schedule starting on `date` keeps. */
export const anchorOf = (date: string) => Number(date.slice(8, 10));
