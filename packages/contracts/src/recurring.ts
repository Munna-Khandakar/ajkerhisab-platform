import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';
import { transactionAmountSchema, transactionDescriptionSchema } from './transactions.js';

/**
 * Recurring income and expense templates (FR-REC-*). Nothing posts by itself: due occurrences
 * wait for the user to record or skip them, oldest first, and only then does the next date move
 * on. Monthly and yearly schedules keep their anchor day (31 Jan → 28 Feb → 31 Mar).
 */
export const recurringKinds = ['income', 'expense'] as const;
export const recurringKindSchema = z.enum(recurringKinds);
export type RecurringKind = z.infer<typeof recurringKindSchema>;

export const recurringFrequencies = ['weekly', 'monthly', 'yearly'] as const;
export const recurringFrequencySchema = z.enum(recurringFrequencies);
export type RecurringFrequency = z.infer<typeof recurringFrequencySchema>;

export const recurringStatusSchema = z.enum(['active', 'paused']);
export type RecurringStatus = z.infer<typeof recurringStatusSchema>;

/** Every 1–12 weeks, months or years. */
export const recurringIntervalSchema = z.number().int().min(1).max(12);

/** How far back a first or next date may be (catching up), and how far ahead. */
export const RECURRING_DAYS_BACK = 366;
export const RECURRING_YEARS_AHEAD = 2;
/** Due occurrences are counted up to this many. */
export const RECURRING_DUE_CAP = 12;

const noteSchema = z.string().trim().max(1000);

export const createRecurringSchema = z.strictObject({
  /** Each transaction's description. */
  name: transactionDescriptionSchema,
  kind: recurringKindSchema,
  amount: transactionAmountSchema,
  accountId: uuidSchema,
  categoryId: uuidSchema,
  payeeId: uuidSchema.nullable().optional(),
  frequency: recurringFrequencySchema,
  interval: recurringIntervalSchema.default(1),
  /** The first occurrence; up to a year back (those occurrences are then due) or 2 years ahead. */
  startDate: isoDateSchema,
});
export type CreateRecurring = z.infer<typeof createRecurringSchema>;

/**
 * The type can't change (the category decides it). Changing `nextDate` or `frequency` re-anchors
 * the schedule on the next date's day. Status: pause, or resume (a next date in the past jumps to
 * the first scheduled date on or after today).
 */
export const updateRecurringSchema = z
  .strictObject({
    name: transactionDescriptionSchema.optional(),
    amount: transactionAmountSchema.optional(),
    accountId: uuidSchema.optional(),
    categoryId: uuidSchema.optional(),
    payeeId: uuidSchema.nullable().optional(),
    frequency: recurringFrequencySchema.optional(),
    interval: recurringIntervalSchema.optional(),
    nextDate: isoDateSchema.optional(),
    status: recurringStatusSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateRecurring = z.infer<typeof updateRecurringSchema>;

/** Record the oldest due occurrence; amount and date default to the template's. */
export const recordOccurrenceSchema = z.strictObject({
  occurrenceDate: isoDateSchema,
  amount: transactionAmountSchema.optional(),
  /** Today or earlier; defaults to the occurrence date. */
  date: isoDateSchema.optional(),
  note: noteSchema.optional(),
});
export type RecordOccurrence = z.infer<typeof recordOccurrenceSchema>;

export const skipOccurrenceSchema = z.strictObject({ occurrenceDate: isoDateSchema });
export type SkipOccurrence = z.infer<typeof skipOccurrenceSchema>;

export const recurringTemplateSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  kind: recurringKindSchema,
  amount: moneyMinorSchema,
  accountId: uuidSchema,
  categoryId: uuidSchema,
  payeeId: uuidSchema.nullable(),
  frequency: recurringFrequencySchema,
  interval: z.number().int(),
  /** The oldest occurrence not yet recorded or skipped. */
  nextDate: isoDateSchema,
  status: recurringStatusSchema,
  /** Active and the next date is today or earlier. */
  due: z.boolean(),
  /** Scheduled dates from the next date up to today, at most `RECURRING_DUE_CAP`. */
  dueCount: z.number().int().min(0),
  /** The next three scheduled dates, starting with `nextDate`. */
  upcoming: z.array(isoDateSchema),
  createdAt: z.iso.datetime({ offset: true }),
});
export type RecurringTemplate = z.infer<typeof recurringTemplateSchema>;

export const recurringListSchema = z.object({
  /** Due first (oldest first), then active by next date, then paused. */
  templates: z.array(recurringTemplateSchema),
});
export type RecurringList = z.infer<typeof recurringListSchema>;

export const occurrenceSchema = z.object({
  id: uuidSchema,
  occurrenceDate: isoDateSchema,
  status: z.enum(['recorded', 'skipped']),
  /** The current version of the recorded transaction (after any edits); null when skipped. */
  transaction: z
    .object({
      id: uuidSchema,
      date: isoDateSchema,
      amount: moneyMinorSchema,
      status: z.enum(['posted', 'reversed']),
    })
    .nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Occurrence = z.infer<typeof occurrenceSchema>;

export const occurrenceListSchema = z.object({
  /** Newest first, at most 60. */
  occurrences: z.array(occurrenceSchema),
});
export type OccurrenceList = z.infer<typeof occurrenceListSchema>;

export const recordOccurrenceResultSchema = z.object({
  template: recurringTemplateSchema,
  transactionId: uuidSchema,
});
export type RecordOccurrenceResult = z.infer<typeof recordOccurrenceResultSchema>;
