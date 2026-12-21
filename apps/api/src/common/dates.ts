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
