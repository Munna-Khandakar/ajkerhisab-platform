import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';
import { MAX_TRANSACTION_MINOR, transactionAmountSchema } from './transactions.js';

const noteSchema = z.string().trim().max(1000);

/**
 * Money borrowed and lent (FR-DEBT-*). Principal is never income or expense: each debt has its
 * own ledger account and the outstanding amount is that account's balance. Interest paid or
 * received is a separate expense or income line in the same repayment entry.
 */
export const debtDirections = ['borrowed', 'lent'] as const;
export const debtDirectionSchema = z.enum(debtDirections);
export type DebtDirection = z.infer<typeof debtDirectionSchema>;

export const debtStatuses = ['open', 'overdue', 'settled', 'cancelled'] as const;
export const debtStatusSchema = z.enum(debtStatuses);
export type DebtStatus = z.infer<typeof debtStatusSchema>;

/** How the debt starts: money moves through an account now, or it was already owed. */
export const debtOpenings = ['moved', 'existing'] as const;
export const debtOpeningSchema = z.enum(debtOpenings);
export type DebtOpening = z.infer<typeof debtOpeningSchema>;

const debtNameSchema = z.string().trim().min(1, 'Enter a name').max(120);
const counterpartySchema = z.string().trim().min(1, 'Enter a person or organization').max(120);

export const createDebtSchema = z
  .strictObject({
    direction: debtDirectionSchema,
    name: debtNameSchema,
    counterparty: counterpartySchema,
    /** For `existing`, what is owed today, not the original loan. */
    amount: transactionAmountSchema,
    opening: debtOpeningSchema,
    /** Required for `moved`: the cash, bank, wallet or savings account the money moved through. */
    accountId: uuidSchema.optional(),
    /** Today or earlier. */
    startDate: isoDateSchema,
    dueDate: isoDateSchema.nullable().optional(),
    note: noteSchema.optional(),
  })
  .refine((v) => v.opening !== 'moved' || v.accountId, {
    message: 'Choose the account the money moved through',
    path: ['accountId'],
  })
  .refine((v) => v.opening !== 'existing' || !v.accountId, {
    message: 'An existing debt moves no money',
    path: ['accountId'],
  })
  .refine((v) => !v.dueDate || v.dueDate >= v.startDate, {
    message: 'The due date can’t be before the start date',
    path: ['dueDate'],
  });
export type CreateDebt = z.infer<typeof createDebtSchema>;

/** Details only; the amount is changed by repayments (or by cancelling and recording again). */
export const updateDebtSchema = z
  .strictObject({
    name: debtNameSchema.optional(),
    counterparty: counterpartySchema.optional(),
    dueDate: isoDateSchema.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateDebt = z.infer<typeof updateDebtSchema>;

/** Zero or more minor units, at most ৳1,000,000,000.00. */
const nonNegativeMinor = z
  .string()
  .regex(/^(0|[1-9]\d{0,11})$/, 'Enter an amount')
  .refine((v) => BigInt(v) <= MAX_TRANSACTION_MINOR, 'Enter an amount up to 1,000,000,000');

export const repayDebtSchema = z
  .strictObject({
    /** Principal repaid or collected: at most what is outstanding. */
    principal: nonNegativeMinor.default('0'),
    /** Interest paid (borrowed: an expense) or received (lent: income). */
    interest: nonNegativeMinor.default('0'),
    /** Expense category (borrowed) or income category (lent). Defaults to Interest / Other income. */
    interestCategoryId: uuidSchema.optional(),
    /** A cash, bank, wallet or savings account. */
    accountId: uuidSchema,
    /** Today or earlier, not before the debt started. */
    date: isoDateSchema,
    note: noteSchema.optional(),
  })
  .refine((v) => BigInt(v.principal) + BigInt(v.interest) > 0n, {
    message: 'Enter a principal or interest amount',
    path: ['principal'],
  });
export type RepayDebt = z.input<typeof repayDebtSchema>;

export const debtListQuerySchema = z.object({
  direction: debtDirectionSchema.optional(),
  /** Settled and cancelled debts too. */
  includeClosed: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export const debtSchema = z.object({
  id: uuidSchema,
  direction: debtDirectionSchema,
  name: z.string(),
  counterparty: z.string(),
  principal: moneyMinorSchema,
  /** Ledger balance of the debt's account: owed (borrowed) or to collect (lent). */
  outstanding: moneyMinorSchema,
  /** Principal repaid or collected so far (posted repayments). */
  repaid: moneyMinorSchema,
  /** Interest paid or received so far (posted repayments). */
  interest: moneyMinorSchema,
  startDate: isoDateSchema,
  dueDate: isoDateSchema.nullable(),
  /** cancelled › settled (nothing outstanding) › overdue (due before today) › open. */
  status: debtStatusSchema,
  /** How it was recorded: through an account, or as an existing debt. */
  opening: debtOpeningSchema,
  createdAt: z.iso.datetime({ offset: true }),
});
export type Debt = z.infer<typeof debtSchema>;

export const debtSummarySchema = z.object({
  /** Outstanding across open debts. */
  borrowed: moneyMinorSchema,
  borrowedCount: z.number().int().min(0),
  lent: moneyMinorSchema,
  lentCount: z.number().int().min(0),
  overdueCount: z.number().int().min(0),
});
export type DebtSummary = z.infer<typeof debtSummarySchema>;

export const debtListSchema = z.object({
  /** Open first (by due date, none last), then settled and cancelled (newest first). */
  debts: z.array(debtSchema),
  summary: debtSummarySchema,
});
export type DebtList = z.infer<typeof debtListSchema>;

export const debtMovementSchema = z.object({
  /** The journal entry. */
  id: uuidSchema,
  kind: z.enum(['opening', 'repayment']),
  date: isoDateSchema,
  principal: moneyMinorSchema,
  interest: moneyMinorSchema,
  /** The cash or bank account; null for an existing debt's opening. */
  accountId: uuidSchema.nullable(),
  interestCategoryId: uuidSchema.nullable(),
  note: z.string().nullable(),
  status: z.enum(['posted', 'reversed']),
  createdAt: z.iso.datetime({ offset: true }),
});
export type DebtMovement = z.infer<typeof debtMovementSchema>;

export const debtMovementListSchema = z.object({
  /** Newest first. */
  movements: z.array(debtMovementSchema),
});
export type DebtMovementList = z.infer<typeof debtMovementListSchema>;

export const repayDebtResultSchema = z.object({ debt: debtSchema, entryId: uuidSchema });
export type RepayDebtResult = z.infer<typeof repayDebtResultSchema>;
