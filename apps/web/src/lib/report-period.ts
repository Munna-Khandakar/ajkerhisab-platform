/**
 * Report periods (P4-06): one month, the last 12 months, or a year, either calendar
 * (January–December) or Bangladesh's fiscal year (July–June, the National Board of Revenue's
 * income year). A year is named by the year it starts in: fiscal 2025 is July 2025 – June 2026.
 * Ranges never end after the current month.
 */
export type ReportView = 'month' | 'last12' | 'year';
export type YearBasis = 'calendar' | 'fiscal';

export interface ReportPeriod {
  view: ReportView;
  /** For `month`. */
  month: string;
  /** For `year`: the year it starts in. */
  year: number;
  basis: YearBasis;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** The year (by its start) that contains a month. */
export function yearOf(month: string, basis: YearBasis): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return basis === 'fiscal' && m < 7 ? y - 1 : y;
}

export function defaultPeriod(thisMonth: string): ReportPeriod {
  return {
    view: 'last12',
    month: thisMonth,
    year: yearOf(thisMonth, 'calendar'),
    basis: 'calendar',
  };
}

/** The months a period covers, clamped to the current month. */
export function periodRange(p: ReportPeriod, thisMonth: string): { from: string; to: string } {
  if (p.view === 'month') {
    const month = p.month > thisMonth ? thisMonth : p.month;
    return { from: month, to: month };
  }
  if (p.view === 'last12') return { from: shiftMonth(thisMonth, -11), to: thisMonth };
  const from = p.basis === 'fiscal' ? `${p.year}-07` : `${p.year}-01`;
  const end = p.basis === 'fiscal' ? `${p.year + 1}-06` : `${p.year}-12`;
  return { from: from > thisMonth ? thisMonth : from, to: end > thisMonth ? thisMonth : end };
}

/** Years to offer, newest first: from the first recorded month (or this one) to now. */
export function yearOptions(
  firstMonth: string | null,
  thisMonth: string,
  basis: YearBasis,
): number[] {
  const last = yearOf(thisMonth, basis);
  const first = Math.min(yearOf(firstMonth ?? thisMonth, basis), last);
  const years: number[] = [];
  for (let y = last; y >= first; y--) years.push(y);
  return years;
}
