import { z } from 'zod';
import { idempotencyKeySchema, isoDateSchema, uuidSchema } from './common.js';
import {
  monthSchema,
  noteSchema,
  recordableKinds,
  transactionDescriptionSchema,
} from './transactions.js';

/*
 * MCP read tools (P6-03, MCP.md §6, FR-AI-003): the inputs AI applications send. Tools never
 * take a workspace id: the workspace comes from the verified grant (ADR-0009, ADR-0010).
 * Every list is paginated or capped, and outputs carry only the fields MCP.md §6 names.
 */

/** Longest date range one list_transactions call may cover (bulk-export guard, MCP.md §9). */
export const MAX_TOOL_RANGE_DAYS = 366;
export const MAX_TOOL_PAGE_SIZE = 50;
export const MAX_BILL_DAYS_AHEAD = 60;

const DAY_MS = 86_400_000;

export const listAccountsInputSchema = z.object({
  include_archived: z.boolean().default(false).describe('Also list archived accounts.'),
});

export const listTransactionsInputSchema = z
  .object({
    from: isoDateSchema.describe('First date, YYYY-MM-DD (Asia/Dhaka calendar).'),
    to: isoDateSchema.describe(
      `Last date, YYYY-MM-DD; at most ${MAX_TOOL_RANGE_DAYS} days after from.`,
    ),
    type: z
      .enum(['income', 'expense', 'transfer'])
      .optional()
      .describe('Only this type. "transfer" includes credit-card payments.'),
    account_id: uuidSchema.optional().describe('Only transactions touching this account.'),
    category_id: uuidSchema.optional().describe('Only this category (and its subcategories).'),
    cursor: z.string().max(200).optional().describe('next_cursor from the previous page.'),
    limit: z.number().int().min(1).max(MAX_TOOL_PAGE_SIZE).default(20),
  })
  .refine((v) => v.from <= v.to, { message: 'to must not be before from.', path: ['to'] })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / DAY_MS < MAX_TOOL_RANGE_DAYS, {
    message: `Ask for at most ${MAX_TOOL_RANGE_DAYS} days at a time.`,
    path: ['to'],
  });

export const monthInputSchema = z.object({
  month: monthSchema.optional().describe('YYYY-MM; defaults to the current month.'),
});

export const getGoalStatusInputSchema = z.object({});

export const listCategoriesAndPayeesInputSchema = z.object({});

/**
 * record_transaction (P6-04, decided 2026-12-23): AI applications record transactions directly.
 * The fields are checked by the same rules as the app's own form (`createTransactionSchema`):
 * income and expense need a category; transfers and card payments need `to_account_id` and
 * take no category or payee. They can never edit, reverse or delete one.
 */
export const recordTransactionInputSchema = z.object({
  type: z
    .enum(recordableKinds)
    .describe('income, expense, transfer (between asset accounts) or card_payment (to a card).'),
  amount: z
    .string()
    .max(40)
    .describe('Taka as a decimal string, e.g. "1500.50": positive, at most 2 decimal places.'),
  date: isoDateSchema
    .optional()
    .describe('YYYY-MM-DD, today or earlier (Asia/Dhaka). Defaults to today.'),
  account_id: uuidSchema.describe(
    'Income: the account paid into. Otherwise the account the money leaves. From list_accounts.',
  ),
  to_account_id: uuidSchema.optional().describe('Transfers and card payments: where it goes.'),
  category_id: uuidSchema
    .optional()
    .describe('Income and expense: a category of the same kind, from list_categories_and_payees.'),
  payee_id: uuidSchema.optional().describe('Income and expense, optional: from the same list.'),
  description: transactionDescriptionSchema.describe('A short label, e.g. "Lunch".'),
  note: noteSchema.optional(),
  idempotency_key: idempotencyKeySchema.describe(
    'A new random id (e.g. a UUID) for each transaction. Send the same one only to retry the ' +
      'same request; it is then recorded once.',
  ),
});

export const listUpcomingBillsInputSchema = z.object({
  days_ahead: z
    .number()
    .int()
    .min(1)
    .max(MAX_BILL_DAYS_AHEAD)
    .default(30)
    .describe(
      'Bills due from today up to this many days ahead. Overdue bills are always included.',
    ),
});

/** Every amount in a tool result: exact minor units (poisha) and a display string. */
export interface ToolMoney {
  minor: string;
  formatted: string;
}

/** Read tools, in the order clients list them. Each call is audited as `ai_tool.<name>`. */
export const aiReadTools = [
  'list_accounts',
  'list_transactions',
  'get_financial_summary',
  'get_budget_status',
  'get_goal_status',
  'list_upcoming_bills',
  'list_categories_and_payees',
] as const;
export type AiReadTool = (typeof aiReadTools)[number];

/** Tools that change data. Recording is audited as `transaction.created` by the client. */
export const aiWriteTools = ['record_transaction'] as const;
export type AiWriteTool = (typeof aiWriteTools)[number];
export type AiTool = AiReadTool | AiWriteTool;

/** Tool-call limits per minute (MCP.md §9): per grant, and per user across their grants. */
export const AI_TOOL_CALLS_PER_MINUTE = { grant: 60, user: 120 } as const;

/** Stable error codes in a tool's error result (MCP.md §6). */
export const aiToolErrorCodes = [
  'FEATURE_UNAVAILABLE',
  'GRANT_REVOKED',
  'VALIDATION_FAILED',
  'RATE_LIMITED',
  'NOT_FOUND',
] as const;
export type AiToolErrorCode = (typeof aiToolErrorCodes)[number];
