import { toDhakaDateString } from '@ajkerhisab/i18n';

/** Today's calendar date (YYYY-MM-DD) in Asia/Dhaka, the workspace time zone in V1. */
export const todayInDhaka = (now: Date = new Date()): string => toDhakaDateString(now);

/**
 * A YYYY-MM month as dates: its first day, its last day and the first day of the next month
 * (for half-open `>= start and < next` queries). Calendar arithmetic only, no time zones.
 */
export function monthRange(month: string): { start: string; end: string; next: string } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end: `${month}-${pad(lastDay)}`,
    next: m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`,
  };
}

/** Shift a YYYY-MM month by whole months (calendar arithmetic). */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Whole months from one YYYY-MM month to another (negative when `to` is earlier). */
export function monthsBetween(from: string, to: string): number {
  const index = (month: string) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    return y * 12 + (m - 1);
  };
  return index(to) - index(from);
}

/** Shift a YYYY-MM-DD date by whole days (calendar arithmetic, no time zones). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
