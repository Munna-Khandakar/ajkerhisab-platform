import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';
import { transactionAmountSchema, transactionDescriptionSchema } from './transactions.js';

/**
 * Bills and subscriptions (FR-BILL-*). A payment is a normal expense in the bill's category,
 * linked to the bill; paid amount and status are derived from posted payments, so reversing one
 * reopens the bill. Fully paying (or closing) a repeating bill creates its next occurrence once.
 */
export const billFrequencies = ['one_time', 'weekly', 'monthly', 'yearly'] as const;
export const billFrequencySchema = z.enum(billFrequencies);
export type BillFrequency = z.infer<typeof billFrequencySchema>;

export const billStatuses = ['upcoming', 'partial', 'overdue', 'paid', 'closed'] as const;
export const billStatusSchema = z.enum(billStatuses);
export type BillStatus = z.infer<typeof billStatusSchema>;

/** Bills due within this many days count as "due soon". */
export const BILL_DUE_SOON_DAYS = 7;

export const createBillSchema = z.strictObject({
  name: transactionDescriptionSchema,
  amount: transactionAmountSchema,
  /** Up to a year back (recording a bill already due) or two years ahead. */
  dueDate: isoDateSchema,
  /** An active expense category; payments are recorded under it. */
  categoryId: uuidSchema,
  payeeId: uuidSchema.nullable().optional(),
  frequency: billFrequencySchema,
});
export type CreateBill = z.infer<typeof createBillSchema>;

/** Open bills only. The amount can't go below what is already paid. */
export const updateBillSchema = z
  .strictObject({
    name: transactionDescriptionSchema.optional(),
    amount: transactionAmountSchema.optional(),
    dueDate: isoDateSchema.optional(),
    categoryId: uuidSchema.optional(),
    payeeId: uuidSchema.nullable().optional(),
    frequency: billFrequencySchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateBill = z.infer<typeof updateBillSchema>;

export const payBillSchema = z.strictObject({
  /** At most what is outstanding. */
  amount: transactionAmountSchema,
  /** Today or earlier. */
  date: isoDateSchema,
  /** A cash, bank, wallet or savings account, or a credit card. */
  accountId: uuidSchema,
  note: z.string().trim().max(1000).optional(),
});
export type PayBill = z.infer<typeof payBillSchema>;

export const billListQuerySchema = z.object({
  /** `open`: not yet paid or closed (default). `settled`: paid or closed, newest first. */
  view: z.enum(['open', 'settled']).default('open'),
});

export const billSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  amount: moneyMinorSchema,
  dueDate: isoDateSchema,
  categoryId: uuidSchema,
  payeeId: uuidSchema.nullable(),
  frequency: billFrequencySchema,
  /** Sum of posted (not reversed) payments. */
  paid: moneyMinorSchema,
  /** Amount minus paid, at least 0; 0 once closed. */
  outstanding: moneyMinorSchema,
  /** closed › paid › overdue (due before today) › partial › upcoming. */
  status: billStatusSchema,
  /** Open and due within `BILL_DUE_SOON_DAYS` days (today included). */
  dueSoon: z.boolean(),
  closedAt: z.iso.datetime({ offset: true }).nullable(),
  /** The bill this one follows, and the one that follows it (if created). */
  previousBillId: uuidSchema.nullable(),
  nextBillId: uuidSchema.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Bill = z.infer<typeof billSchema>;

export const billSummarySchema = z.object({
  /** Open bills: what is still owed and how many. */
  outstanding: moneyMinorSchema,
  openCount: z.number().int().min(0),
  overdue: moneyMinorSchema,
  overdueCount: z.number().int().min(0),
  /** Paid or closed bills (all of them, not only those listed). */
  settledCount: z.number().int().min(0),
  /** Posted bill payments dated this month (Asia/Dhaka). */
  paidThisMonth: moneyMinorSchema,
});
export type BillSummary = z.infer<typeof billSummarySchema>;

export const billListSchema = z.object({
  view: z.enum(['open', 'settled']),
  /** Open: by due date. Settled: newest due date first, at most 50. */
  bills: z.array(billSchema),
  summary: billSummarySchema,
});
export type BillList = z.infer<typeof billListSchema>;

export const billPaymentSchema = z.object({
  id: uuidSchema,
  transactionId: uuidSchema,
  date: isoDateSchema,
  amount: moneyMinorSchema,
  accountId: uuidSchema,
  /** A reversed payment no longer counts toward the bill. */
  status: z.enum(['posted', 'reversed']),
  createdAt: z.iso.datetime({ offset: true }),
});
export type BillPayment = z.infer<typeof billPaymentSchema>;

export const billPaymentListSchema = z.object({
  /** Newest first. */
  payments: z.array(billPaymentSchema),
});
export type BillPaymentList = z.infer<typeof billPaymentListSchema>;

export const payBillResultSchema = z.object({
  bill: billSchema,
  transactionId: uuidSchema,
  /** Created by this payment (a repeating bill paid in full). */
  nextBill: billSchema.nullable(),
});
export type PayBillResult = z.infer<typeof payBillResultSchema>;
