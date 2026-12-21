import { z } from 'zod';
import { accountSummarySchema } from './accounts.js';
import { isoDateSchema, moneyMinorSchema } from './common.js';
import { monthSchema } from './transactions.js';

/**
 * Financial summary for one calendar month (FR-DASH-001). Every figure is a sum of journal
 * lines, so it reconciles with the ledger by construction:
 * - income: credits to income categories, less reversals;
 * - expenses: debits to expense categories, less refunds and reversals (a month with only
 *   refunds can be negative);
 * - net cash flow: the change in liquid accounts (`liquidAccountTypes`) from the month's
 *   transactions. Transfers between them cancel out, a card purchase is not cash out but paying
 *   the card is, and opening balances are not cash flow;
 * - balances: the accounts' balances at the end of `asOf`.
 * Transfers, card payments and opening balances are never income or expense.
 */
export const summaryQuerySchema = z.object({
  /** Defaults to the current month in Asia/Dhaka. */
  month: monthSchema.optional(),
});
export type SummaryQuery = z.infer<typeof summaryQuerySchema>;

export const financialSummarySchema = z.object({
  month: monthSchema,
  /** The month's last day, or today for the current month. */
  asOf: isoDateSchema,
  income: moneyMinorSchema,
  expenses: moneyMinorSchema,
  netCashFlow: moneyMinorSchema,
  balances: accountSummarySchema,
});
export type FinancialSummary = z.infer<typeof financialSummarySchema>;
