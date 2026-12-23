import { describe, expect, it } from 'vitest';
import type { Bill, Budget, Debt, Goal } from '@ajkerhisab/contracts';
import {
  buildInsights,
  monthProgress,
  currentWindow,
  previousWindow,
  type InsightInput,
} from './insight-rules.js';

const CAT = '00000000-0000-4000-8000-000000000001';
const GOAL = '00000000-0000-4000-8000-000000000002';

const budget = (over: Partial<Budget>): Budget => ({
  id: '00000000-0000-4000-8000-0000000000b1',
  month: '2026-12',
  categoryId: null,
  limit: '100000',
  spent: '0',
  remaining: '100000',
  percentUsed: 0,
  over: false,
  ...over,
});

const base = (over: Partial<InsightInput> = {}): InsightInput => ({
  today: '2026-12-10',
  budgets: [],
  categoryNames: new Map([[CAT, 'Groceries']]),
  bills: [],
  debts: [],
  goals: [],
  spending: { current: 0n, previous: 0n },
  ...over,
});

describe('monthProgress and previousWindow', () => {
  it('counts days and caps last month’s window at its length', () => {
    expect(monthProgress('2026-12-10')).toEqual({ day: 10, days: 31 });
    expect(previousWindow('2026-12-10')).toEqual({ start: '2026-11-01', end: '2026-11-10' });
    expect(previousWindow('2026-03-31')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    expect(previousWindow('2026-01-15')).toEqual({ start: '2025-12-01', end: '2025-12-15' });
    // Equal windows at month end: 1–28 March against February, not 1–31.
    expect(currentWindow('2026-03-31')).toEqual({ start: '2026-03-01', end: '2026-03-28' });
    expect(currentWindow('2026-12-10')).toEqual({ start: '2026-12-01', end: '2026-12-10' });
    expect(currentWindow('2026-12-31')).toEqual({ start: '2026-12-01', end: '2026-12-30' });
  });
});

describe('buildInsights', () => {
  it('projects the overall budget only after a week, rounding down', () => {
    // ৳400 in 10 of 31 days → ৳1,240 by month end, over ৳1,000.
    const overall = budget({ spent: '40000', percentUsed: 40 });
    expect(buildInsights(base({ budgets: [overall] }))).toEqual([
      {
        rule: 'budget_pace',
        tone: 'warning',
        spent: '40000',
        limit: '100000',
        projected: '124000',
      },
    ]);
    expect(buildInsights(base({ today: '2026-12-06', budgets: [overall] }))).toEqual([]);
    // ৳300 in 10 days → ৳930: on track, nothing to say.
    expect(buildInsights(base({ budgets: [budget({ spent: '30000' })] }))).toEqual([]);
  });

  it('reports budgets over and near their limit', () => {
    const insights = buildInsights(
      base({
        budgets: [
          budget({ spent: '120000', over: true, percentUsed: 120 }),
          budget({ categoryId: CAT, limit: '10000', spent: '8500', percentUsed: 85 }),
        ],
      }),
    );
    expect(insights.map((i) => i.rule)).toEqual(['budget_over', 'budget_near']);
    expect(insights[1]).toMatchObject({ name: 'Groceries', percent: 85, tone: 'info' });
  });

  it('sums overdue and soon-due bills, and overdue debts by direction', () => {
    const bill = (dueDate: string, status: Bill['status'], outstanding: string) =>
      ({ dueDate, status, outstanding }) as Bill;
    const debt = (direction: Debt['direction'], outstanding: string) =>
      ({ direction, status: 'overdue', outstanding }) as Debt;
    const insights = buildInsights(
      base({
        bills: [
          bill('2026-12-01', 'overdue', '500'),
          bill('2026-12-10', 'upcoming', '1000'),
          bill('2026-12-13', 'partial', '250'),
          bill('2026-12-14', 'upcoming', '9999'),
        ],
        debts: [debt('borrowed', '3000'), debt('lent', '700'), debt('lent', '300')],
      }),
    );
    expect(insights).toEqual([
      { rule: 'bills_overdue', tone: 'warning', count: 1, amount: '500' },
      { rule: 'debts_overdue', tone: 'warning', direction: 'borrowed', count: 1, amount: '3000' },
      { rule: 'bills_due', tone: 'info', count: 2, amount: '1250' },
      { rule: 'debts_overdue', tone: 'info', direction: 'lent', count: 2, amount: '1000' },
    ]);
  });

  it('compares spending with the same days last month at ±20%', () => {
    const at = (current: bigint, previous: bigint) =>
      buildInsights(base({ spending: { current, previous } }));
    expect(at(12000n, 10000n)).toMatchObject([
      { rule: 'spending_change', direction: 'up', percent: 20, tone: 'warning', day: 10 },
    ]);
    expect(at(11999n, 10000n)).toEqual([]);
    expect(at(7000n, 10000n)).toMatchObject([{ direction: 'down', percent: 30, tone: 'good' }]);
    expect(at(5000n, 0n)).toEqual([]);
  });

  it('flags active goals behind pace or past their date', () => {
    const goal = (over: Partial<Goal>) =>
      ({
        id: GOAL,
        name: 'Eid',
        status: 'active',
        reached: false,
        overdue: false,
        neededPerMonth: null,
        monthlyPace: null,
        remaining: '5000',
        ...over,
      }) as Goal;
    expect(
      buildInsights(base({ goals: [goal({ neededPerMonth: '2000', monthlyPace: '1500' })] })),
    ).toMatchObject([{ rule: 'goal_behind', neededPerMonth: '2000', monthlyPace: '1500' }]);
    expect(buildInsights(base({ goals: [goal({ neededPerMonth: '2000' })] }))).toMatchObject([
      { rule: 'goal_behind', monthlyPace: null },
    ]);
    expect(
      buildInsights(base({ goals: [goal({ neededPerMonth: '2000', monthlyPace: '2000' })] })),
    ).toEqual([]);
    expect(buildInsights(base({ goals: [goal({ overdue: true })] }))).toMatchObject([
      { rule: 'goal_overdue', remaining: '5000', tone: 'warning' },
    ]);
    expect(buildInsights(base({ goals: [goal({ overdue: true, status: 'completed' })] }))).toEqual(
      [],
    );
  });
});
