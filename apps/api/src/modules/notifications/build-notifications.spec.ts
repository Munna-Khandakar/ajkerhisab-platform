import { describe, expect, it } from 'vitest';
import type { Bill, Budget, Debt, RecurringTemplate } from '@ajkerhisab/contracts';
import { buildNotifications, type NotificationInput } from './build-notifications.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const input = (over: Partial<NotificationInput> = {}): NotificationInput => ({
  today: '2026-12-10',
  bills: [],
  templates: [],
  debts: [],
  budgets: [],
  categoryNames: new Map([[id(9), 'Groceries']]),
  ...over,
});

const bill = (n: number, dueDate: string, status: Bill['status']) =>
  ({ id: id(n), name: `Bill ${n}`, dueDate, status, outstanding: '1000' }) as Bill;

describe('buildNotifications', () => {
  it('reminds of overdue bills and bills due within three days, keyed by due date', () => {
    const list = buildNotifications(
      input({
        bills: [
          bill(1, '2026-12-13', 'upcoming'),
          bill(2, '2026-12-14', 'upcoming'),
          bill(3, '2026-12-01', 'overdue'),
          bill(4, '2026-12-10', 'partial'),
        ],
      }),
      new Set(),
    );
    expect(list.map((n) => n.key)).toEqual([
      `bill_overdue:${id(3)}:2026-12-01`,
      `bill_due:${id(4)}:2026-12-10`,
      `bill_due:${id(1)}:2026-12-13`,
    ]);
  });

  it('covers due scheduled transactions, overdue debts and overspent budgets', () => {
    const list = buildNotifications(
      input({
        templates: [
          {
            id: id(5),
            name: 'Rent',
            kind: 'expense',
            amount: '2000',
            status: 'active',
            due: true,
            dueCount: 2,
            nextDate: '2026-11-01',
          },
          {
            id: id(6),
            name: 'Paused',
            status: 'paused',
            due: true,
            dueCount: 1,
            nextDate: '2026-12-01',
          },
          {
            id: id(7),
            name: 'Later',
            status: 'active',
            due: false,
            dueCount: 0,
            nextDate: '2026-12-20',
          },
        ] as RecurringTemplate[],
        debts: [
          {
            id: id(8),
            name: 'Loan',
            direction: 'borrowed',
            status: 'overdue',
            dueDate: '2026-12-05',
            outstanding: '500',
          },
          {
            id: id(10),
            name: 'Open',
            direction: 'lent',
            status: 'open',
            dueDate: '2027-01-05',
            outstanding: '500',
          },
        ] as Debt[],
        budgets: [
          {
            id: id(11),
            month: '2026-12',
            categoryId: null,
            spent: '120',
            limit: '100',
            over: true,
          },
          {
            id: id(12),
            month: '2026-12',
            categoryId: id(9),
            spent: '90',
            limit: '100',
            over: false,
          },
          {
            id: id(13),
            month: '2026-12',
            categoryId: id(9),
            spent: '150',
            limit: '100',
            over: true,
          },
        ] as Budget[],
      }),
      new Set([`budget_over:${id(11)}`]),
    );
    expect(list).toMatchObject([
      {
        kind: 'debt_overdue',
        key: `debt_overdue:${id(8)}:2026-12-05`,
        read: false,
        direction: 'borrowed',
      },
      {
        kind: 'recurring_due',
        key: `recurring_due:${id(5)}:2026-11-01`,
        dueCount: 2,
        recurringKind: 'expense',
      },
      { kind: 'budget_over', key: `budget_over:${id(13)}`, name: 'Groceries', read: false },
      { kind: 'budget_over', key: `budget_over:${id(11)}`, name: null, read: true },
    ]);
    expect(list).toHaveLength(4);
  });
});
