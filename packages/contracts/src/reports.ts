import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';
import { debtDirectionSchema, debtStatusSchema } from './debts.js';
import { goalStatusSchema } from './goals.js';
import { categoryIconSchema, categoryKindSchema } from './organize.js';
import { monthSchema } from './transactions.js';

/**
 * Reports (FR-REP-*). Every figure is a sum of journal lines in minor units, so reports reconcile
 * with the ledger (and with `/summary`) by construction. Transfers, card payments, debt
 * principal, opening balances and savings allocations are never income or expense.
 */

/** Reports that can be exported as CSV. */
export const reportNameSchema = z.enum([
  'cashflow',
  'spending',
  'networth',
  'budgets',
  'savings',
  'debts',
]);
export type ReportName = z.infer<typeof reportNameSchema>;

/** The longest range one report covers: two years of months. */
export const MAX_REPORT_MONTHS = 24;

const monthIndex = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return y * 12 + (m - 1);
};

/** Whole months from `from` to `to`, both included. */
export const reportMonthCount = (from: string, to: string) => monthIndex(to) - monthIndex(from) + 1;

/** An inclusive range of calendar months, at most 24, ending no later than this month. */
export const reportRangeSchema = z
  .object({ from: monthSchema, to: monthSchema })
  .refine((q) => q.from <= q.to, {
    path: ['from'],
    message: 'The start month must not be after the end month.',
  })
  .refine((q) => q.from > q.to || reportMonthCount(q.from, q.to) <= MAX_REPORT_MONTHS, {
    path: ['from'],
    message: `A report covers at most ${MAX_REPORT_MONTHS} months.`,
  });
export type ReportRange = z.infer<typeof reportRangeSchema>;

export const spendingReportQuerySchema = z
  .object({
    from: monthSchema,
    to: monthSchema,
    /** Expense (spending, the default) or income (by source). */
    kind: categoryKindSchema.default('expense'),
  })
  .refine((q) => q.from <= q.to, {
    path: ['from'],
    message: 'The start month must not be after the end month.',
  })
  .refine((q) => q.from > q.to || reportMonthCount(q.from, q.to) <= MAX_REPORT_MONTHS, {
    path: ['from'],
    message: `A report covers at most ${MAX_REPORT_MONTHS} months.`,
  });
export type SpendingReportQuery = z.infer<typeof spendingReportQuerySchema>;

const reportBase = {
  from: monthSchema,
  to: monthSchema,
  /** The month of the earliest journal entry, or null for an empty workspace (period pickers). */
  firstMonth: monthSchema.nullable(),
};

/**
 * One month of cash flow, two ways:
 * - income vs expenses (FR-REP-001): only income and expense categories, net of refunds;
 * - money in and out of liquid accounts (cash, bank, wallets, savings): per entry, its net change
 *   to liquid accounts counts as in (positive) or out (negative). Transfers between liquid
 *   accounts cancel out; debt principal and card payments count; opening balances don't.
 *   Reversed entries and their reversals are left out of the gross in and out (they cancel).
 */
export const cashflowMonthSchema = z.object({
  month: monthSchema,
  income: moneyMinorSchema,
  expenses: moneyMinorSchema,
  /** income − expenses. */
  net: moneyMinorSchema,
  cashIn: moneyMinorSchema,
  cashOut: moneyMinorSchema,
  /** cashIn − cashOut: equals the summary's `netCashFlow` for the month. */
  netCash: moneyMinorSchema,
});
export type CashflowMonth = z.infer<typeof cashflowMonthSchema>;

export const cashflowReportSchema = z.object({
  ...reportBase,
  /**
   * The month of the earliest income, expense or refund, or null: where a pace average may
   * start (opening balances are often dated before you started).
   */
  firstActivityMonth: monthSchema.nullable(),
  /** Every month of the range, oldest first, zero when nothing happened. */
  months: z.array(cashflowMonthSchema),
  totals: cashflowMonthSchema.omit({ month: true }),
});
export type CashflowReport = z.infer<typeof cashflowReportSchema>;

export const spendingSubcategorySchema = z.object({
  categoryId: uuidSchema,
  name: z.string(),
  archived: z.boolean(),
  amount: moneyMinorSchema,
});

export const spendingGroupSchema = z.object({
  categoryId: uuidSchema,
  name: z.string(),
  color: z.string(),
  icon: categoryIconSchema,
  archived: z.boolean(),
  /** The main category plus its subcategories. */
  amount: moneyMinorSchema,
  /** Recorded on the main category itself. */
  own: moneyMinorSchema,
  /** Share of the total in basis points (1/100 of a percent), rounded half up; null when not meaningful. */
  shareBp: z.number().int().nullable(),
  subcategories: z.array(spendingSubcategorySchema),
});
export type SpendingGroup = z.infer<typeof spendingGroupSchema>;

/**
 * Net amounts per category (FR-REP-002): split lines count in their own categories, refunds and
 * reversals are subtracted. Only categories with a non-zero amount, largest first.
 */
export const spendingReportSchema = z.object({
  ...reportBase,
  kind: categoryKindSchema,
  total: moneyMinorSchema,
  categories: z.array(spendingGroupSchema),
});
export type SpendingReport = z.infer<typeof spendingReportSchema>;

export const networthPointSchema = z.object({
  month: monthSchema,
  /** The month's last day, or today for the current month. */
  asOf: isoDateSchema,
  liquid: moneyMinorSchema,
  assets: moneyMinorSchema,
  liabilities: moneyMinorSchema,
  netWorth: moneyMinorSchema,
});
export type NetworthPoint = z.infer<typeof networthPointSchema>;

export const networthAccountSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  /** An account type, or `loan_receivable` / `loan_payable` for a debt. */
  subtype: z.string(),
  class: z.enum(['asset', 'liability']),
  /** In the account's natural sign: what it holds (asset) or what is owed (liability). */
  balance: moneyMinorSchema,
  archived: z.boolean(),
});
export type NetworthAccount = z.infer<typeof networthAccountSchema>;

/**
 * Net worth by month end (FR-REP-003): assets − liabilities, every asset and liability account
 * included (archived ones and debts too). `accounts`: balances on the last point's date; archived
 * accounts only when they still hold a balance.
 */
export const networthReportSchema = z.object({
  ...reportBase,
  points: z.array(networthPointSchema),
  accounts: z.array(networthAccountSchema),
});
export type NetworthReport = z.infer<typeof networthReportSchema>;

/* Budget performance, savings progress and debt summary (FR-REP-004, P4-06b). */

export const budgetReportMonthSchema = z.object({
  month: monthSchema,
  /** Budgets set for the month (overall and categories). */
  budgetCount: z.number().int().min(0),
  /** Of those, how many were overspent. */
  overCount: z.number().int().min(0),
  /** The overall budget, or null when the month had none. */
  overallLimit: moneyMinorSchema.nullable(),
  /** All spending in the month, net of refunds (as the overall budget counts it). */
  spent: moneyMinorSchema,
});
export type BudgetReportMonth = z.infer<typeof budgetReportMonthSchema>;

export const budgetReportCategorySchema = z.object({
  categoryId: uuidSchema,
  name: z.string(),
  /** The main category's name for a subcategory, else null. */
  parentName: z.string().nullable(),
  /** Months in the range with a budget for this category. */
  budgetedMonths: z.number().int().min(0),
  /** Sum of those months' limits, and of their spending (subcategories included). */
  limit: moneyMinorSchema,
  spent: moneyMinorSchema,
  overMonths: z.number().int().min(0),
});
export type BudgetReportCategory = z.infer<typeof budgetReportCategorySchema>;

/**
 * Budget performance (same figures as the Budgets page, month by month): every month of the
 * range, and every category budgeted in it.
 */
export const budgetReportSchema = z.object({
  ...reportBase,
  months: z.array(budgetReportMonthSchema),
  categories: z.array(budgetReportCategorySchema),
});
export type BudgetReport = z.infer<typeof budgetReportSchema>;

export const savingsReportGoalSchema = z.object({
  goalId: uuidSchema,
  name: z.string(),
  status: goalStatusSchema,
  target: moneyMinorSchema,
  /** Allocations dated on or before the range's last day. */
  savedAtEnd: moneyMinorSchema,
  /** Net allocations dated within the range (releases subtract). */
  allocated: moneyMinorSchema,
  /** floor(savedAtEnd × 100 ÷ target). */
  percentAtEnd: z.number().int().min(0),
});
export type SavingsReportGoal = z.infer<typeof savingsReportGoalSchema>;

/**
 * Savings progress: money set aside for goals (virtual allocations: never income, expense or a
 * cash movement). Goals with any allocation up to the range's end, or still active.
 */
export const savingsReportSchema = z.object({
  ...reportBase,
  months: z.array(z.object({ month: monthSchema, allocated: moneyMinorSchema })),
  totals: z.object({
    allocated: moneyMinorSchema,
    savedAtEnd: moneyMinorSchema,
    target: moneyMinorSchema,
  }),
  goals: z.array(savingsReportGoalSchema),
});
export type SavingsReport = z.infer<typeof savingsReportSchema>;

export const debtReportItemSchema = z.object({
  debtId: uuidSchema,
  name: z.string(),
  counterparty: z.string(),
  direction: debtDirectionSchema,
  principal: moneyMinorSchema,
  /** What was still owed (borrowed) or to collect (lent) on the range's last day. */
  outstandingAtEnd: moneyMinorSchema,
  /** Principal repaid or collected within the range, net of reversals. */
  principalInPeriod: moneyMinorSchema,
  /** Interest paid or received within the range, net of reversals. */
  interestInPeriod: moneyMinorSchema,
  /** On the range's last day: open, overdue or settled. */
  status: debtStatusSchema,
});
export type DebtReportItem = z.infer<typeof debtReportItemSchema>;

/** Debt summary: debts started by the range's end (cancelled ones are left out). */
export const debtReportSchema = z.object({
  ...reportBase,
  totals: z.object({
    borrowedOutstanding: moneyMinorSchema,
    lentOutstanding: moneyMinorSchema,
    principalRepaid: moneyMinorSchema,
    interestPaid: moneyMinorSchema,
    principalCollected: moneyMinorSchema,
    interestReceived: moneyMinorSchema,
  }),
  debts: z.array(debtReportItemSchema),
});
export type DebtReport = z.infer<typeof debtReportSchema>;

/** Spending by payee (dashboard widget): refunds and reversals count for the original's payee. */
export const payeeReportItemSchema = z.object({
  /** Null: spending without a payee. */
  payeeId: uuidSchema.nullable(),
  name: z.string().nullable(),
  archived: z.boolean(),
  amount: moneyMinorSchema,
});
export type PayeeReportItem = z.infer<typeof payeeReportItemSchema>;

export const payeeReportSchema = z.object({
  ...reportBase,
  /** Equals the spending report's total for the same range. */
  total: moneyMinorSchema,
  /** Largest first; payees whose net spending is zero are left out. */
  payees: z.array(payeeReportItemSchema),
});
export type PayeeReport = z.infer<typeof payeeReportSchema>;
