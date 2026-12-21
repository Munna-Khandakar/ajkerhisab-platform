import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';

/**
 * Income and expense transactions (FR-TX-001, FR-TX-006 edit, FR-TX-007). Each is one balanced
 * journal entry: income debits the account and credits the category; expense debits the
 * category and credits the account. Transfers, refunds and splits are separate items.
 */

export const transactionKinds = ['income', 'expense'] as const;
export const transactionKindSchema = z.enum(transactionKinds);
export type TransactionKind = z.infer<typeof transactionKindSchema>;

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
const noteSchema = z.string().trim().max(1000);
/** Up to 10 distinct tags. */
const tagIdsSchema = z
  .array(uuidSchema)
  .max(10, 'Choose at most 10 tags')
  .refine((ids) => new Set(ids).size === ids.length, 'Each tag can be chosen once');

export const createTransactionSchema = z.strictObject({
  kind: transactionKindSchema,
  amount: transactionAmountSchema,
  /** Calendar date in Asia/Dhaka; today or earlier. */
  date: isoDateSchema,
  /** One of the user's accounts (cash, bank, wallet, card…). */
  accountId: uuidSchema,
  /** A category (main or sub) of the same kind. */
  categoryId: uuidSchema,
  description: transactionDescriptionSchema,
  payeeId: uuidSchema.nullable().optional(),
  tagIds: tagIdsSchema.optional(),
  note: noteSchema.optional(),
});
export type CreateTransaction = z.input<typeof createTransactionSchema>;

/**
 * Edit. Changing kind, amount, date, account or category reverses the original and posts a
 * linked replacement (a new id, shown as Edited). Description, note, payee and tags change in
 * place on the current version.
 */
export const updateTransactionSchema = z
  .strictObject({
    kind: transactionKindSchema.optional(),
    amount: transactionAmountSchema.optional(),
    date: isoDateSchema.optional(),
    accountId: uuidSchema.optional(),
    categoryId: uuidSchema.optional(),
    description: transactionDescriptionSchema.optional(),
    payeeId: uuidSchema.nullable().optional(),
    tagIds: tagIdsSchema.optional(),
    note: noteSchema.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateTransaction = z.infer<typeof updateTransactionSchema>;

export const transactionSchema = z.object({
  id: uuidSchema,
  kind: transactionKindSchema,
  date: isoDateSchema,
  /** Positive amount in minor units. */
  amount: moneyMinorSchema,
  accountId: uuidSchema,
  categoryId: uuidSchema,
  description: z.string(),
  note: z.string().nullable(),
  payeeId: uuidSchema.nullable(),
  tagIds: z.array(uuidSchema),
  source: z.enum(['manual', 'import', 'recurring', 'ai_draft', 'bill', 'system']),
  /** True when this version replaced an earlier one. */
  edited: z.boolean(),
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
  categoryId: true,
  createdAt: true,
});
export type TransactionVersion = z.infer<typeof transactionVersionSchema>;

export const transactionDetailSchema = transactionSchema.extend({
  /** Earlier versions, newest first. Empty unless edited. */
  history: z.array(transactionVersionSchema),
});
export type TransactionDetail = z.infer<typeof transactionDetailSchema>;

/** YYYY-MM, a calendar month in Asia/Dhaka. */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

export const transactionListQuerySchema = z.object({
  /** Omit for all dates. */
  month: monthSchema.optional(),
  kind: transactionKindSchema.optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type TransactionListQuery = z.infer<typeof transactionListQuerySchema>;

export const transactionPageSchema = z.object({
  transactions: z.array(transactionSchema),
  nextCursor: z.string().nullable(),
});
export type TransactionPage = z.infer<typeof transactionPageSchema>;
