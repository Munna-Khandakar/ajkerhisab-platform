import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';
import { debtDirectionSchema } from './debts.js';
import { recurringKindSchema } from './recurring.js';
import { monthSchema } from './transactions.js';

/** Open bills due within this many days (today included) get a reminder. */
export const NOTIFICATION_BILL_DUE_DAYS = 3;

export const notificationKinds = [
  'bill_overdue',
  'bill_due',
  'recurring_due',
  'debt_overdue',
  'budget_over',
] as const;
export const notificationKindSchema = z.enum(notificationKinds);
export type NotificationKind = z.infer<typeof notificationKindSchema>;

/**
 * `<kind>:<id>` or `<kind>:<id>:<date>`. The date is part of the key so a bill's next due date,
 * or a scheduled transaction's next occurrence, is a new (unread) reminder.
 */
export const notificationKeySchema = z
  .string()
  .regex(
    /^(bill_overdue|bill_due|recurring_due|debt_overdue|budget_over):[0-9a-f-]{36}(:\d{4}-\d{2}-\d{2})?$/,
  );

const base = { key: notificationKeySchema, read: z.boolean() };

/** A live reminder built from current data (FR-NOTIF-001); it lasts until you deal with it. */
export const notificationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('bill_overdue'),
    ...base,
    billId: uuidSchema,
    name: z.string(),
    /** Still to pay. */
    amount: moneyMinorSchema,
    date: isoDateSchema,
  }),
  z.object({
    kind: z.literal('bill_due'),
    ...base,
    billId: uuidSchema,
    name: z.string(),
    amount: moneyMinorSchema,
    date: isoDateSchema,
  }),
  z.object({
    kind: z.literal('recurring_due'),
    ...base,
    templateId: uuidSchema,
    name: z.string(),
    recurringKind: recurringKindSchema,
    amount: moneyMinorSchema,
    /** The earliest occurrence waiting to be recorded or skipped. */
    date: isoDateSchema,
    dueCount: z.number().int().min(1),
  }),
  z.object({
    kind: z.literal('debt_overdue'),
    ...base,
    debtId: uuidSchema,
    name: z.string(),
    direction: debtDirectionSchema,
    /** Outstanding principal. */
    amount: moneyMinorSchema,
    date: isoDateSchema,
  }),
  z.object({
    kind: z.literal('budget_over'),
    ...base,
    budgetId: uuidSchema,
    /** Null: the overall budget. */
    categoryId: uuidSchema.nullable(),
    name: z.string().nullable(),
    month: monthSchema,
    spent: moneyMinorSchema,
    limit: moneyMinorSchema,
  }),
]);
export type Notification = z.infer<typeof notificationSchema>;

export const notificationListSchema = z.object({
  unreadCount: z.number().int().min(0),
  /** Unread first; then overdue, due, budgets; oldest date first. */
  notifications: z.array(notificationSchema),
});
export type NotificationList = z.infer<typeof notificationListSchema>;

export const markNotificationsReadSchema = z.strictObject({
  keys: z.array(notificationKeySchema).min(1).max(100),
});
export type MarkNotificationsRead = z.infer<typeof markNotificationsReadSchema>;
