import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';

/**
 * Transactions (FR-TX-001..003, FR-TX-006 edit, FR-TX-007). Each is one balanced journal entry:
 * - income: Dr account · Cr income category; expense: Dr expense category · Cr account;
 * - transfer and card payment: Dr destination account · Cr source account. They move money
 *   between the user's own accounts and are never income or expense.
 * - a split expense: one Dr line per expense category (2–10) · Cr account. The lines add up
 *   exactly to the total (FR-TX-004).
 * - refund: Dr the original expense's account · Cr its category, linked to that expense
 *   (FR-TX-005). Recorded from the expense, never created directly.
 * Any of them can be reversed (FR-TX-006): a mirror entry cancels it and it shows as reversed.
 */

export const incomeExpenseKinds = ['income', 'expense'] as const;
export const movementKinds = ['transfer', 'card_payment'] as const;
/** Kinds a user records directly with POST /transactions. */
export const recordableKinds = [...incomeExpenseKinds, ...movementKinds] as const;
export const transactionKinds = [...recordableKinds, 'refund'] as const;
export const transactionKindSchema = z.enum(transactionKinds);
export type TransactionKind = z.infer<typeof transactionKindSchema>;
export type IncomeExpenseKind = (typeof incomeExpenseKinds)[number];
export type MovementKind = (typeof movementKinds)[number];

/** Transfers and card payments move money between the user's own accounts. */
export const isMovementKind = (kind: TransactionKind): kind is MovementKind =>
  kind === 'transfer' || kind === 'card_payment';

/** Largest single transaction: ৳1,000,000,000.00 (FR-TX-001, prototype limit), in poisha. */
export const MAX_TRANSACTION_MINOR = 100_000_000_000n;

/** A positive amount in minor units, at most ৳1,000,000,000.00. */
export const transactionAmountSchema = moneyMinorSchema.refine(
  (v) => /^[1-9]\d{0,11}$/.test(v) && BigInt(v) <= MAX_TRANSACTION_MINOR,
  'Enter an amount between 0.01 and 1,000,000,000',
);

export const transactionDescriptionSchema = z
  .string()
  .trim()
  .min(1, 'Enter a description')
  .max(200);
export const noteSchema = z.string().trim().max(1000);
/** Up to 10 distinct tags. */
const tagIdsSchema = z
  .array(uuidSchema)
  .max(10, 'Choose at most 10 tags')
  .refine((ids) => new Set(ids).size === ids.length, 'Each tag can be chosen once');

/** Lines in a split expense (FR-TX-004; V1 UI limit decided 2026-12-20). */
export const MIN_SPLIT_LINES = 2;
export const MAX_SPLIT_LINES = 10;

export const splitLineSchema = z.strictObject({
  /** An expense category (main or sub). */
  categoryId: uuidSchema,
  amount: transactionAmountSchema,
});
export type SplitLine = z.infer<typeof splitLineSchema>;

/** 2–10 lines, each with a different category. */
export const splitLinesSchema = z
  .array(splitLineSchema)
  .min(MIN_SPLIT_LINES, `Use at least ${MIN_SPLIT_LINES} categories`)
  .max(MAX_SPLIT_LINES, `Use at most ${MAX_SPLIT_LINES} categories`)
  .refine(
    (lines) => new Set(lines.map((l) => l.categoryId)).size === lines.length,
    'Each category can be used once',
  );

/** Exact sum of split amounts, in minor units. */
export const splitTotal = (lines: readonly { amount: string }[]) =>
  lines.reduce((sum, l) => sum + BigInt(l.amount), 0n);

const common = {
  amount: transactionAmountSchema,
  /** Calendar date in Asia/Dhaka; today or earlier. */
  date: isoDateSchema,
  description: transactionDescriptionSchema,
  tagIds: tagIdsSchema.optional(),
  note: noteSchema.optional(),
};

/**
 * Income or expense. Give a category, or (expense only) `splits` instead: 2–10 lines with
 * different expense categories that add up exactly to `amount`.
 */
export const createIncomeExpenseSchema = z
  .strictObject({
    kind: z.enum(incomeExpenseKinds),
    /** One of the user's accounts (cash, bank, wallet, card…). */
    accountId: uuidSchema,
    /** A category (main or sub) of the same kind. Omit when giving `splits`. */
    categoryId: uuidSchema.optional(),
    /** Expense only: the breakdown by category, instead of `categoryId`. */
    splits: splitLinesSchema.optional(),
    payeeId: uuidSchema.nullable().optional(),
    ...common,
  })
  .superRefine((v, ctx) => {
    if (v.splits) {
      if (v.kind !== 'expense') {
        ctx.addIssue({ code: 'custom', path: ['splits'], message: 'Only expenses can be split' });
      } else if (v.categoryId) {
        ctx.addIssue({
          code: 'custom',
          path: ['categoryId'],
          message: 'Give a category or splits, not both',
        });
      } else if (splitTotal(v.splits) !== BigInt(v.amount)) {
        ctx.addIssue({
          code: 'custom',
          path: ['splits'],
          message: 'The split amounts must add up to the total',
        });
      }
    } else if (!v.categoryId) {
      ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Choose a category' });
    }
  });

/**
 * Transfer: between two different asset accounts (cash, bank, wallets, savings, other assets).
 * Card payment: from an asset account to a credit card, at most what the card owes. Neither
 * has a category or payee; fees are recorded as separate expenses.
 */
export const createMovementSchema = z.strictObject({
  kind: z.enum(movementKinds),
  /** Where the money comes from. */
  accountId: uuidSchema,
  /** Where it goes. */
  toAccountId: uuidSchema,
  ...common,
});

/**
 * A refund of an unsplit expense, into the account it was paid from and against its category.
 * All refunds of one expense together can't exceed it; the date can't be before the expense.
 */
export const createRefundSchema = z.strictObject({
  amount: transactionAmountSchema,
  date: isoDateSchema,
  description: transactionDescriptionSchema,
  tagIds: tagIdsSchema.optional(),
  note: noteSchema.optional(),
});
export type CreateRefund = z.infer<typeof createRefundSchema>;

export const createTransactionSchema = z.discriminatedUnion('kind', [
  createIncomeExpenseSchema,
  createMovementSchema,
]);
export type CreateTransaction = z.input<typeof createTransactionSchema>;

/**
 * Edit. Changing kind, amount, date, account, destination account or category reverses the
 * original and posts a linked replacement (a new id, shown as Edited). Description, note, payee
 * and tags change in place on the current version. Kind changes stay within income ↔ expense
 * or transfer ↔ card payment; the server checks that the fields fit the kind.
 * `splits` replaces an expense's breakdown (or splits a single-category expense); `categoryId`
 * turns a split expense back into a single category. When the amount of a split expense
 * changes, send the new `splits` too: they must add up to the new total.
 * A refund changes only its description, note and tags. An expense with refunds keeps its
 * kind, amount, date, account and category until its refunds are reversed.
 */
export const updateTransactionSchema = z
  .strictObject({
    kind: transactionKindSchema.optional(),
    amount: transactionAmountSchema.optional(),
    date: isoDateSchema.optional(),
    accountId: uuidSchema.optional(),
    toAccountId: uuidSchema.optional(),
    categoryId: uuidSchema.optional(),
    splits: splitLinesSchema.optional(),
    description: transactionDescriptionSchema.optional(),
    payeeId: uuidSchema.nullable().optional(),
    tagIds: tagIdsSchema.optional(),
    note: noteSchema.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine((v) => !(v.categoryId && v.splits), {
    path: ['categoryId'],
    message: 'Give a category or splits, not both',
  });
export type UpdateTransaction = z.infer<typeof updateTransactionSchema>;

export const transactionSchema = z.object({
  id: uuidSchema,
  kind: transactionKindSchema,
  date: isoDateSchema,
  /** Positive amount in minor units. */
  amount: moneyMinorSchema,
  /** The account for income/expense; the source for transfers and card payments. */
  accountId: uuidSchema,
  /** Destination of a transfer or card payment; null for income/expense. */
  toAccountId: uuidSchema.nullable(),
  /** Null for transfers, card payments and split expenses. */
  categoryId: uuidSchema.nullable(),
  /** A split expense's lines, in order; empty when not split. */
  splits: z.array(z.object({ categoryId: uuidSchema, amount: moneyMinorSchema })),
  description: z.string(),
  note: z.string().nullable(),
  payeeId: uuidSchema.nullable(),
  tagIds: z.array(uuidSchema),
  /** `ai`: recorded by a connected AI application (P6-04). */
  source: z.enum(['manual', 'import', 'recurring', 'ai_draft', 'bill', 'system', 'ai']),
  /** True when this version replaced an earlier one. */
  edited: z.boolean(),
  /** `reversed`: cancelled by a reversal; it no longer counts in balances or totals. */
  status: z.enum(['posted', 'reversed']),
  /** A refund's original expense; null otherwise. */
  refundOfId: uuidSchema.nullable(),
  /** Total of an expense's active refunds, in minor units ("0" when none). */
  refundedAmount: moneyMinorSchema,
  createdAt: z.iso.datetime({ offset: true }),
});
export type Transaction = z.infer<typeof transactionSchema>;

/** An earlier version of an edited transaction (reversed and replaced). */
export const transactionVersionSchema = transactionSchema.pick({
  id: true,
  kind: true,
  date: true,
  amount: true,
  accountId: true,
  toAccountId: true,
  categoryId: true,
  splits: true,
  createdAt: true,
});
export type TransactionVersion = z.infer<typeof transactionVersionSchema>;

/** One active refund of an expense. */
export const refundSummarySchema = z.object({
  id: uuidSchema,
  date: isoDateSchema,
  amount: moneyMinorSchema,
  description: z.string(),
});
export type RefundSummary = z.infer<typeof refundSummarySchema>;

export const transactionDetailSchema = transactionSchema.extend({
  /** Earlier versions, newest first. Empty unless edited. */
  history: z.array(transactionVersionSchema),
  /** An expense's active refunds, oldest first. */
  refunds: z.array(refundSummarySchema),
});
export type TransactionDetail = z.infer<typeof transactionDetailSchema>;

/** YYYY-MM, a calendar month in Asia/Dhaka. */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

export const MAX_SEARCH_LENGTH = 100;

/**
 * Search and filters (FR-TX-008). Every filter narrows the list (AND). The period is a month or
 * a date range (`from`/`to`, inclusive, either end optional), never both; omit both for all dates.
 */
const transactionFilterSchema = z.object({
  month: monthSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  /** One kind or several, comma-separated (e.g. `transfer,card_payment`). */
  kind: z
    .string()
    .max(80)
    .optional()
    .transform((v) => (v ? [...new Set(v.split(','))] : undefined))
    .pipe(z.array(transactionKindSchema).min(1).optional()),
  /**
   * Text, case-insensitive: description, note, payee, category (or its main category) and
   * account names. Blank means no search.
   */
  q: z
    .string()
    .trim()
    .max(MAX_SEARCH_LENGTH)
    .optional()
    .transform((v) => v || undefined),
  /** Either side of a transfer or card payment. */
  accountId: uuidSchema.optional(),
  /** A main category includes its subcategories; a split matches on any of its lines. */
  categoryId: uuidSchema.optional(),
  payeeId: uuidSchema.optional(),
  tagId: uuidSchema.optional(),
});

function checkPeriod(
  v: { month?: string | undefined; from?: string | undefined; to?: string | undefined },
  ctx: z.RefinementCtx,
) {
  if (v.month && (v.from || v.to)) {
    ctx.addIssue({
      code: 'custom',
      path: ['month'],
      message: 'Use a month or a date range, not both.',
    });
  }
  if (v.from && v.to && v.from > v.to) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: 'The range ends before it starts.' });
  }
}

export const transactionListQuerySchema = transactionFilterSchema
  .extend({
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .superRefine(checkPeriod);
export type TransactionListQuery = z.infer<typeof transactionListQuerySchema>;

/** Most rows one CSV export returns; past this, narrow the dates. */
export const MAX_EXPORT_ROWS = 20_000;

/**
 * CSV export (FR-TX-011): the same filters as the list, without paging, so the file holds what
 * the user is looking at.
 */
export const transactionExportQuerySchema = transactionFilterSchema.superRefine(checkPeriod);
export type TransactionExportQuery = z.infer<typeof transactionExportQuerySchema>;

/** Columns of the exported CSV, in order. Headers are English so files work in any language. */
export const transactionCsvColumns = [
  'date',
  'type',
  'amount_bdt',
  'account',
  'destination',
  'category',
  'splits',
  'description',
  'note',
  'payee',
  'tags',
  'source',
  'status',
  'id',
  'refund_of_id',
] as const;

export const transactionPageSchema = z.object({
  transactions: z.array(transactionSchema),
  nextCursor: z.string().nullable(),
});
export type TransactionPage = z.infer<typeof transactionPageSchema>;
