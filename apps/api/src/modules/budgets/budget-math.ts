import { BUDGET_MONTHS_AHEAD } from '@ajkerhisab/contracts';

/** Pure budget arithmetic: bigint minor units, calendar months, no floating point. */

/** Shift a YYYY-MM month by whole months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Budgets can change from the current month to `BUDGET_MONTHS_AHEAD` months ahead. */
export function editableMonthError(
  month: string,
  thisMonth: string,
): 'month_in_past' | 'month_too_far' | null {
  if (month < thisMonth) return 'month_in_past';
  if (month > shiftMonth(thisMonth, BUDGET_MONTHS_AHEAD)) return 'month_too_far';
  return null;
}

export interface BudgetFigures {
  remaining: bigint;
  /** floor(spent × 100 ÷ limit), 0 when nothing (or less than nothing) was spent. */
  percentUsed: number;
  over: boolean;
}

export function budgetFigures(limit: bigint, spent: bigint): BudgetFigures {
  if (limit <= 0n) throw new RangeError('A budget limit is more than zero');
  return {
    remaining: limit - spent,
    // bigint division truncates; with spent > 0 and limit > 0 that is rounding down.
    percentUsed: spent > 0n ? Number((spent * 100n) / limit) : 0,
    over: spent > limit,
  };
}

export interface CategoryNode {
  id: string;
  parentId: string | null;
  ledgerAccountId: string;
}

/**
 * Spending per category for a month from per-ledger-account sums: a category's own spending
 * plus, for a main category, its subcategories'.
 */
export function spendingByCategory(
  categories: readonly CategoryNode[],
  byLedgerAccount: ReadonlyMap<string, bigint>,
): Map<string, bigint> {
  const result = new Map<string, bigint>();
  for (const c of categories) {
    const own = byLedgerAccount.get(c.ledgerAccountId) ?? 0n;
    result.set(c.id, (result.get(c.id) ?? 0n) + own);
    if (c.parentId) result.set(c.parentId, (result.get(c.parentId) ?? 0n) + own);
  }
  return result;
}
