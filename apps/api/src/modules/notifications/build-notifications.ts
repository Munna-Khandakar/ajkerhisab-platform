import {
  NOTIFICATION_BILL_DUE_DAYS,
  type Bill,
  type Budget,
  type Debt,
  type Notification,
  type RecurringTemplate,
} from '@ajkerhisab/contracts';
import { addDays } from '../../common/dates.js';

export interface NotificationInput {
  today: string;
  /** Open bills. */
  bills: readonly Bill[];
  templates: readonly RecurringTemplate[];
  /** Open debts. */
  debts: readonly Debt[];
  /** This month's budgets. */
  budgets: readonly Budget[];
  categoryNames: ReadonlyMap<string, string>;
}

type Unread = Notification extends infer N
  ? N extends Notification
    ? Omit<N, 'read'>
    : never
  : never;

const RANK: Record<Notification['kind'], number> = {
  bill_overdue: 0,
  debt_overdue: 0,
  recurring_due: 1,
  bill_due: 2,
  budget_over: 3,
};

/** The live reminders (FR-NOTIF-001), marked read from the member's stored keys. */
export function buildNotifications(
  input: NotificationInput,
  readKeys: ReadonlySet<string>,
): Notification[] {
  const items: Unread[] = [];
  const dueBy = addDays(input.today, NOTIFICATION_BILL_DUE_DAYS);

  for (const b of input.bills) {
    if (b.status === 'overdue') {
      items.push({
        kind: 'bill_overdue',
        key: `bill_overdue:${b.id}:${b.dueDate}`,
        billId: b.id,
        name: b.name,
        amount: b.outstanding,
        date: b.dueDate,
      });
    } else if (b.dueDate >= input.today && b.dueDate <= dueBy) {
      items.push({
        kind: 'bill_due',
        key: `bill_due:${b.id}:${b.dueDate}`,
        billId: b.id,
        name: b.name,
        amount: b.outstanding,
        date: b.dueDate,
      });
    }
  }

  for (const t of input.templates) {
    if (t.status !== 'active' || !t.due) continue;
    items.push({
      kind: 'recurring_due',
      key: `recurring_due:${t.id}:${t.nextDate}`,
      templateId: t.id,
      name: t.name,
      recurringKind: t.kind,
      amount: t.amount,
      date: t.nextDate,
      dueCount: Math.max(1, t.dueCount),
    });
  }

  for (const d of input.debts) {
    if (d.status !== 'overdue' || !d.dueDate) continue;
    items.push({
      kind: 'debt_overdue',
      key: `debt_overdue:${d.id}:${d.dueDate}`,
      debtId: d.id,
      name: d.name,
      direction: d.direction,
      amount: d.outstanding,
      date: d.dueDate,
    });
  }

  for (const b of input.budgets) {
    if (!b.over) continue;
    items.push({
      kind: 'budget_over',
      key: `budget_over:${b.id}`,
      budgetId: b.id,
      categoryId: b.categoryId,
      name: b.categoryId ? (input.categoryNames.get(b.categoryId) ?? '') : null,
      month: b.month,
      spent: b.spent,
      limit: b.limit,
    });
  }

  const dateOf = (n: Unread) => ('date' in n ? n.date : `${n.month}-01`);
  return items
    .map((n) => ({ ...n, read: readKeys.has(n.key) }) as Notification)
    .sort(
      (a, b) =>
        Number(a.read) - Number(b.read) ||
        RANK[a.kind] - RANK[b.kind] ||
        dateOf(a).localeCompare(dateOf(b)) ||
        a.key.localeCompare(b.key),
    );
}
