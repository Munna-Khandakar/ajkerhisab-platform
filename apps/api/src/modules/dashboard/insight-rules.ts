import {
  INSIGHT_BILLS_DUE_DAYS,
  INSIGHT_BUDGET_NEAR_PERCENT,
  INSIGHT_MIN_DAYS,
  INSIGHT_SPENDING_CHANGE_PERCENT,
  type Bill,
  type Budget,
  type Debt,
  type DebtDirection,
  type Goal,
  type Insight,
  type InsightTone,
} from '@ajkerhisab/contracts';
import { addDays, monthRange } from '../../common/dates.js';

export interface InsightInput {
  /** YYYY-MM-DD, Asia/Dhaka. */
  today: string;
  /** This month's budgets, overall first. */
  budgets: readonly Budget[];
  categoryNames: ReadonlyMap<string, string>;
  /** Open bills. */
  bills: readonly Bill[];
  /** Open debts. */
  debts: readonly Debt[];
  goals: readonly Goal[];
  /** Expenses net of refunds over equal windows: this month from the 1st (see currentWindow) and the same days last month. */
  spending: { current: bigint; previous: bigint };
}

const TONE_ORDER: Record<InsightTone, number> = { warning: 0, info: 1, good: 2 };

/** Whole days of the month so far, and in the month. */
export function monthProgress(today: string): { day: number; days: number } {
  return {
    day: Number(today.slice(8, 10)),
    days: Number(monthRange(today.slice(0, 7)).end.slice(8)),
  };
}

/** The last day of last month's comparison window: the same day number, capped at its length. */
export function previousWindow(today: string): { start: string; end: string } {
  const { start } = monthRange(today.slice(0, 7));
  const last = monthRange(addDays(start, -1).slice(0, 7));
  const day = Math.min(monthProgress(today).day, Number(last.end.slice(8)));
  return { start: last.start, end: `${last.start.slice(0, 8)}${String(day).padStart(2, '0')}` };
}

/**
 * This month's comparison window, the same number of days as {@link previousWindow}: on the
 * 29th–31st after a shorter month it stops at that month's length (e.g. 1–28 March against
 * February), so the two windows always cover equal days.
 */
export function currentWindow(today: string): { start: string; end: string } {
  const { start } = monthRange(today.slice(0, 7));
  const days = Number(previousWindow(today).end.slice(8));
  return { start, end: `${start.slice(0, 8)}${String(days).padStart(2, '0')}` };
}

/** Deterministic rules over ledger figures (FR-DASH-006); warnings first, then info, then good. */
export function buildInsights(input: InsightInput): Insight[] {
  const out: Insight[] = [];
  const { day, days } = monthProgress(input.today);

  for (const b of input.budgets) {
    const spent = BigInt(b.spent);
    const limit = BigInt(b.limit);
    if (b.categoryId === null) {
      if (b.over) {
        out.push({
          rule: 'budget_over',
          tone: 'warning',
          categoryId: null,
          name: null,
          spent: b.spent,
          limit: b.limit,
        });
      } else if (day >= INSIGHT_MIN_DAYS && day < days && spent > 0n) {
        // Rounded down: a projection, never shown as more than the arithmetic gives.
        const projected = (spent * BigInt(days)) / BigInt(day);
        if (projected > limit) {
          out.push({
            rule: 'budget_pace',
            tone: 'warning',
            spent: b.spent,
            limit: b.limit,
            projected: projected.toString(),
          });
        }
      }
      continue;
    }
    const name = input.categoryNames.get(b.categoryId) ?? '';
    if (b.over) {
      out.push({
        rule: 'budget_over',
        tone: 'warning',
        categoryId: b.categoryId,
        name,
        spent: b.spent,
        limit: b.limit,
      });
    } else if (b.percentUsed >= INSIGHT_BUDGET_NEAR_PERCENT) {
      out.push({
        rule: 'budget_near',
        tone: 'info',
        categoryId: b.categoryId,
        name,
        percent: b.percentUsed,
      });
    }
  }

  const dueBy = addDays(input.today, INSIGHT_BILLS_DUE_DAYS);
  const overdueBills = input.bills.filter((b) => b.status === 'overdue');
  const dueBills = input.bills.filter(
    (b) => b.status !== 'overdue' && b.dueDate >= input.today && b.dueDate <= dueBy,
  );
  const sum = (xs: readonly { outstanding: string }[]) =>
    xs.reduce((acc, x) => acc + BigInt(x.outstanding), 0n).toString();
  if (overdueBills.length > 0) {
    out.push({
      rule: 'bills_overdue',
      tone: 'warning',
      count: overdueBills.length,
      amount: sum(overdueBills),
    });
  }
  if (dueBills.length > 0) {
    out.push({ rule: 'bills_due', tone: 'info', count: dueBills.length, amount: sum(dueBills) });
  }

  for (const direction of ['borrowed', 'lent'] as const satisfies readonly DebtDirection[]) {
    const late = input.debts.filter((d) => d.status === 'overdue' && d.direction === direction);
    if (late.length > 0) {
      out.push({
        rule: 'debts_overdue',
        tone: direction === 'borrowed' ? 'warning' : 'info',
        direction,
        count: late.length,
        amount: sum(late),
      });
    }
  }

  const { current, previous } = input.spending;
  if (day >= INSIGHT_MIN_DAYS && previous > 0n) {
    const diff = current - previous;
    const magnitude = diff < 0n ? -diff : diff;
    // Rounded down, so a change shown as 20% is at least 20%.
    const percent = Number((magnitude * 100n) / previous);
    if (percent >= INSIGHT_SPENDING_CHANGE_PERCENT) {
      out.push({
        rule: 'spending_change',
        tone: diff > 0n ? 'warning' : 'good',
        direction: diff > 0n ? 'up' : 'down',
        percent,
        current: current.toString(),
        previous: previous.toString(),
        // The days compared (both windows), shorter than today's day after a short month.
        day: Number(previousWindow(input.today).end.slice(8)),
      });
    }
  }

  for (const g of input.goals) {
    if (g.status !== 'active' || g.reached) continue;
    if (g.overdue) {
      out.push({
        rule: 'goal_overdue',
        tone: 'warning',
        goalId: g.id,
        name: g.name,
        remaining: g.remaining,
      });
    } else if (
      g.neededPerMonth !== null &&
      BigInt(g.monthlyPace ?? '0') < BigInt(g.neededPerMonth)
    ) {
      out.push({
        rule: 'goal_behind',
        tone: 'info',
        goalId: g.id,
        name: g.name,
        neededPerMonth: g.neededPerMonth,
        monthlyPace: g.monthlyPace,
      });
    }
  }

  // Stable sort keeps each tone's rule order.
  return out.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
}
