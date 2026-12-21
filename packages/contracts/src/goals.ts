import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';
import { monthSchema, transactionAmountSchema } from './transactions.js';

/**
 * Savings goals (FR-GOAL-*). Allocations are virtual: they never move money or change balances,
 * income or expenses. History is append-only; a mistake is corrected with an opposite
 * allocation. A goal shows "reached" when savings meet the target, but only the user marks it
 * completed (then it takes no more allocations until reopened).
 */
export const goalStatuses = ['active', 'completed', 'archived'] as const;
export const goalStatusSchema = z.enum(goalStatuses);
export type GoalStatus = z.infer<typeof goalStatusSchema>;

export const goalNameSchema = z.string().trim().min(1).max(80);
/** More than zero, at most ৳1,000,000,000.00. */
export const goalAmountSchema = transactionAmountSchema;
export const allocationNoteSchema = z.string().trim().max(200);

export const goalListQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export const createGoalSchema = z.strictObject({
  name: goalNameSchema,
  target: goalAmountSchema,
  targetDate: isoDateSchema.nullable().optional(),
  /** An active asset account the savings are kept in (for a shortfall warning only). */
  linkedAccountId: uuidSchema.nullable().optional(),
  /** Already set aside: recorded as the first allocation, dated today. */
  initialAmount: goalAmountSchema.optional(),
});
export type CreateGoal = z.infer<typeof createGoalSchema>;

/**
 * Details and lifecycle. Status moves: active → completed (mark completed), completed → active
 * (reopen), active or completed → archived, archived → active (restore).
 */
export const updateGoalSchema = z
  .strictObject({
    name: goalNameSchema.optional(),
    target: goalAmountSchema.optional(),
    targetDate: isoDateSchema.nullable().optional(),
    linkedAccountId: uuidSchema.nullable().optional(),
    status: goalStatusSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateGoal = z.infer<typeof updateGoalSchema>;

export const createAllocationSchema = z.strictObject({
  /** `add` sets money aside; `withdraw` releases it (never more than is saved). */
  type: z.enum(['add', 'withdraw']),
  amount: goalAmountSchema,
  /** Today or earlier (Asia/Dhaka). */
  date: isoDateSchema,
  note: allocationNoteSchema.optional(),
});
export type CreateAllocation = z.infer<typeof createAllocationSchema>;

export const goalSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  target: moneyMinorSchema,
  targetDate: isoDateSchema.nullable(),
  linkedAccountId: uuidSchema.nullable(),
  status: goalStatusSchema,
  completedAt: z.iso.datetime({ offset: true }).nullable(),
  /** Sum of allocations, never negative. */
  saved: moneyMinorSchema,
  /** Target minus saved, at least 0. */
  remaining: moneyMinorSchema,
  /** floor(saved × 100 ÷ target); can exceed 100. */
  percent: z.number().int().min(0),
  /** Savings meet the target. */
  reached: z.boolean(),
  /** Net allocations over the last 90 days ÷ 3, rounded down; null without positive pace. */
  monthlyPace: moneyMinorSchema.nullable(),
  /** The month the target is reached at that pace; null when reached or without pace. */
  estimatedMonth: monthSchema.nullable(),
  /** Remaining ÷ months until the target date, rounded up; null without a future target date. */
  neededPerMonth: moneyMinorSchema.nullable(),
  /** The target date has passed without reaching the target. */
  overdue: z.boolean(),
  /**
   * How much the active goals linked to this goal's account exceed that account's balance;
   * null when there is no shortfall (a warning, never a block).
   */
  linkedAccountShortfall: moneyMinorSchema.nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Goal = z.infer<typeof goalSchema>;

export const goalListSchema = z.object({
  /** Active first (by target date, then name), then completed, then archived. */
  goals: z.array(goalSchema),
  archivedCount: z.number().int().min(0),
});
export type GoalList = z.infer<typeof goalListSchema>;

export const allocationSchema = z.object({
  id: uuidSchema,
  /** Signed: positive adds, negative withdraws. */
  amount: moneyMinorSchema,
  date: isoDateSchema,
  note: z.string().nullable(),
  /** Savings right after this allocation (in date order). */
  savedAfter: moneyMinorSchema,
  createdAt: z.iso.datetime({ offset: true }),
});
export type Allocation = z.infer<typeof allocationSchema>;

export const allocationListSchema = z.object({
  /** Newest first. */
  allocations: z.array(allocationSchema),
});
export type AllocationList = z.infer<typeof allocationListSchema>;
