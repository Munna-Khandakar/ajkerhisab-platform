import { monthsBetween, shiftMonth } from '../../common/dates.js';

/** Pure savings-goal arithmetic: bigint minor units, calendar months, no floating point. */

/** Days of allocations that set the pace, and the months they stand for. */
export const PACE_DAYS = 90;
const PACE_MONTHS = 3n;
/** Estimates further out than this are not shown (a pace of a few poisha a month). */
const MAX_ESTIMATE_MONTHS = 1200;

export interface GoalFigures {
  remaining: bigint;
  percent: number;
  reached: boolean;
  monthlyPace: bigint | null;
  estimatedMonth: string | null;
  neededPerMonth: bigint | null;
  overdue: boolean;
}

/** Division rounding up, for positive operands. */
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

export function goalFigures(input: {
  target: bigint;
  saved: bigint;
  /** Net allocations dated within the last `PACE_DAYS` days, today included. */
  recentNet: bigint;
  targetDate: string | null;
  today: string;
}): GoalFigures {
  const { target, saved, recentNet, targetDate, today } = input;
  if (target <= 0n) throw new RangeError('A goal target is more than zero');
  const thisMonth = today.slice(0, 7);
  const reached = saved >= target;
  const remaining = reached ? 0n : target - saved;

  // Pace: the last 90 days' net allocations as a monthly amount, rounded down.
  const pace = recentNet > 0n ? recentNet / PACE_MONTHS : 0n;
  let estimatedMonth: string | null = null;
  if (!reached && pace > 0n) {
    // This month counts as the first, as in "needed per month" and the savings calculator: a
    // pace equal to the monthly amount needed reaches the target in the target date's month.
    const months = ceilDiv(remaining, pace);
    if (months <= BigInt(MAX_ESTIMATE_MONTHS))
      estimatedMonth = shiftMonth(thisMonth, Number(months) - 1);
  }

  // Needed per month: what's left spread over the months up to the target date's month, this
  // month included, rounded up so the target is met.
  let neededPerMonth: bigint | null = null;
  if (!reached && targetDate && targetDate >= today) {
    const monthsLeft = BigInt(monthsBetween(thisMonth, targetDate.slice(0, 7)) + 1);
    neededPerMonth = ceilDiv(remaining, monthsLeft);
  }

  return {
    remaining,
    // bigint division truncates; with saved > 0 that is rounding down.
    percent: saved > 0n ? Number((saved * 100n) / target) : 0,
    reached,
    monthlyPace: pace > 0n ? pace : null,
    estimatedMonth,
    neededPerMonth,
    overdue: !reached && targetDate !== null && targetDate < today,
  };
}

/** Status changes the user may make (FR-GOAL-004). */
export function canMoveGoal(from: string, to: string): boolean {
  if (from === to) return true;
  const allowed: Record<string, readonly string[]> = {
    active: ['completed', 'archived'],
    completed: ['active', 'archived'],
    archived: ['active'],
  };
  return allowed[from]?.includes(to) ?? false;
}

/**
 * The most that can be withdrawn on `date` without the goal ever holding less than nothing:
 * what was saved by the end of that day, and no more than the lowest running total after it
 * (later withdrawals already spent from it). `rows` are the goal's allocations in history order
 * (date, then creation); a new allocation sorts after the existing ones on its date.
 */
export function withdrawableOn(
  rows: readonly { amount: bigint; date: string }[],
  date: string,
): bigint {
  let running = 0n;
  let limit: bigint | null = null; // set once the rows pass `date`
  for (const r of rows) {
    if (r.date > date && limit === null) limit = running;
    running += r.amount;
    if (limit !== null && running < limit) limit = running;
  }
  return limit ?? running;
}
