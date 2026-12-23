import { monthlySavingRequired } from '@ajkerhisab/calculators';
import { divRound, money } from '@ajkerhisab/money';
import { shiftMonth } from './report-period';

/**
 * The in-app savings calculator (P5-03, FR-CALC-002). Pure, so it can be tested without a page.
 * Amounts are minor-unit strings, as the API sends them; months are YYYY-MM in Asia/Dhaka.
 */

/** The longest plan the calculator accepts, as on the public calculator. */
export const MAX_PLAN_MONTHS = 600;
/** Full months of history behind the "what you've been saving" comparison. */
export const PACE_WINDOW_MONTHS = 3;
/** Estimates further out than this aren't shown (a pace of a few poisha a month). */
const MAX_ESTIMATE_MONTHS = 1200;

/** Whole months from `from` to `to` (YYYY-MM); negative when `to` is earlier. */
export function monthsBetween(from: string, to: string): number {
  const index = (month: string) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    return y * 12 + m;
  };
  return index(to) - index(from);
}

export type SavingsPlan =
  | { ok: true; months: number; remaining: string; monthly: string }
  | { ok: false; problem: 'past_date' | 'too_far' };

/**
 * Monthly saving needed to reach `target` by `targetDate`, the same rule as savings goals: the
 * months up to the target date's month, this month included, and the monthly amount rounded
 * up to the poisha so the target is always met. A start above the target needs nothing more.
 */
export function savingsPlan(input: {
  target: string;
  saved: string;
  targetDate: string;
  today: string;
}): SavingsPlan {
  if (input.targetDate < input.today) return { ok: false, problem: 'past_date' };
  const months = monthsBetween(input.today.slice(0, 7), input.targetDate.slice(0, 7)) + 1;
  if (months > MAX_PLAN_MONTHS) return { ok: false, problem: 'too_far' };
  const saved = BigInt(input.saved);
  const result = monthlySavingRequired({
    target: money(BigInt(input.target)),
    // A negative balance (an overdrawn account) counts as nothing saved yet.
    saved: money(saved > 0n ? saved : 0n),
    months,
  });
  return {
    ok: true,
    months,
    remaining: result.remaining.minor.toString(),
    monthly: result.monthly.minor.toString(),
  };
}

/**
 * The full months to average for the comparison: the last three complete months, but only
 * those after the month of your first income or expense (usually the partial month you started
 * in; an opening balance dated earlier doesn't count). Null when there isn't a full month of
 * history yet.
 */
export function paceWindow(
  firstMonth: string | null,
  thisMonth: string,
): { from: string; to: string; months: number } | null {
  if (!firstMonth) return null;
  const to = shiftMonth(thisMonth, -1);
  const earliest = shiftMonth(firstMonth, 1);
  const windowStart = shiftMonth(thisMonth, -PACE_WINDOW_MONTHS);
  const from = earliest > windowStart ? earliest : windowStart;
  if (from > to) return null;
  return { from, to, months: monthsBetween(from, to) + 1 };
}

/**
 * Income minus expenses over the pace window, from a cash flow report covering the last three
 * full months. Null when there isn't a full month of history yet.
 */
export function windowNet(
  report: { firstActivityMonth: string | null; months: { month: string; net: string }[] },
  thisMonth: string,
): { totalNet: string; months: number } | null {
  const window = paceWindow(report.firstActivityMonth, thisMonth);
  if (!window) return null;
  const total = report.months
    .filter((m) => m.month >= window.from && m.month <= window.to)
    .reduce((sum, m) => sum + BigInt(m.net), 0n);
  return { totalNet: total.toString(), months: window.months };
}

/** Income minus expenses per month over a window, rounded down (floor) to the poisha. */
export function monthlyAverage(totalNet: string, months: number): string {
  return divRound(BigInt(totalNet), BigInt(months), 'floor').toString();
}

export interface PaceCheck {
  /** Income minus expenses per month over the window, rounded down (floor) to the poisha. */
  average: string;
  /** How much more a month the plan needs than the average; null when the average covers it. */
  shortfall: string | null;
  /**
   * When the target would be reached saving the average each month from this month on, or
   * null when the average is zero or less (or the estimate is absurdly far).
   */
  reachMonth: string | null;
}

export function paceCheck(input: {
  /** Income minus expenses over the whole window (the cash flow report's `totals.net`). */
  totalNet: string;
  windowMonths: number;
  monthly: string;
  remaining: string;
  thisMonth: string;
}): PaceCheck {
  const average = BigInt(monthlyAverage(input.totalNet, input.windowMonths));
  const monthly = BigInt(input.monthly);
  const remaining = BigInt(input.remaining);
  let reachMonth: string | null = null;
  if (remaining > 0n && average > 0n) {
    // This month counts as the first, as in the plan, so saving exactly `monthly` reaches the
    // target in the target month.
    const months = divRound(remaining, average, 'ceil');
    if (months <= BigInt(MAX_ESTIMATE_MONTHS)) {
      reachMonth = shiftMonth(input.thisMonth, Number(months) - 1);
    }
  }
  return {
    average: average.toString(),
    shortfall: average < monthly ? (monthly - average).toString() : null,
    reachMonth,
  };
}
