import { z } from 'zod';
import { moneyMinorSchema, uuidSchema } from './common.js';
import { monthSchema, transactionAmountSchema } from './transactions.js';

/**
 * Monthly budgets (FR-BUD-*). A budget is a plan: it never moves or reserves money. Spending is
 * computed from posted expenses net of refunds; a main category's budget includes its
 * subcategories. Budgets can be changed for the current month and up to
 * `BUDGET_MONTHS_AHEAD` months ahead; past months are view-only.
 */
export const BUDGET_MONTHS_AHEAD = 12;

/** More than zero, at most ৳1,000,000,000.00 (same bounds as a transaction amount). */
export const budgetLimitSchema = transactionAmountSchema;

export const budgetListQuerySchema = z.object({
  /** Defaults to the current month (Asia/Dhaka). */
  month: monthSchema.optional(),
});
export type BudgetListQuery = z.infer<typeof budgetListQuerySchema>;

export const createBudgetSchema = z.strictObject({
  month: monthSchema,
  /** Null: the overall budget for all spending. Otherwise an active expense category. */
  categoryId: uuidSchema.nullable(),
  limit: budgetLimitSchema,
});
export type CreateBudget = z.infer<typeof createBudgetSchema>;

/** Only the limit changes; to move a budget, remove it and set a new one. */
export const updateBudgetSchema = z.strictObject({ limit: budgetLimitSchema });
export type UpdateBudget = z.infer<typeof updateBudgetSchema>;

/** Copy the previous month's budgets into `month`, keeping any that `month` already has. */
export const copyBudgetsSchema = z.strictObject({ month: monthSchema });
export type CopyBudgets = z.infer<typeof copyBudgetsSchema>;

export const budgetSchema = z.object({
  id: uuidSchema,
  month: monthSchema,
  categoryId: uuidSchema.nullable(),
  limit: moneyMinorSchema,
  /** Expenses net of refunds in the month; negative if refunds exceed spending. */
  spent: moneyMinorSchema,
  /** Limit minus spent; negative when over budget. */
  remaining: moneyMinorSchema,
  /** floor(spent × 100 ÷ limit), never below 0; can exceed 100. */
  percentUsed: z.number().int().min(0),
  over: z.boolean(),
});
export type Budget = z.infer<typeof budgetSchema>;

export const budgetListSchema = z.object({
  month: monthSchema,
  /** Whether budgets for this month can be set, edited, removed or copied into. */
  editable: z.boolean(),
  /** Overall first, then by category. */
  budgets: z.array(budgetSchema),
  /** How many budgets the previous month has (to offer copying them). */
  previousMonthCount: z.number().int().min(0),
});
export type BudgetList = z.infer<typeof budgetListSchema>;

export const copyBudgetsResultSchema = z.object({
  month: monthSchema,
  copied: z.number().int().min(0),
  /** Already budgeted this month, or the category is archived. */
  kept: z.number().int().min(0),
});
export type CopyBudgetsResult = z.infer<typeof copyBudgetsResultSchema>;
