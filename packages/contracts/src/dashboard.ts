import { z } from 'zod';
import { isoDateSchema, moneyMinorSchema, uuidSchema } from './common.js';
import { debtDirectionSchema } from './debts.js';
import { monthSchema } from './transactions.js';
import type { Objective } from './workspaces.js';

/** Dashboard widgets (FR-DASH-002), in their default order. */
export const dashboardWidgetIds = [
  'insights',
  'trend',
  'spending',
  'budgets',
  'pace',
  'accounts',
  'recent',
  'bills',
  'goals',
  'debts',
  'recurring',
  'payees',
] as const;
export const dashboardWidgetIdSchema = z.enum(dashboardWidgetIds);
export type DashboardWidgetId = z.infer<typeof dashboardWidgetIdSchema>;

/** Shown before a member customises the dashboard, whatever they chose at onboarding. */
export const alwaysShownWidgets: readonly DashboardWidgetId[] = ['insights', 'trend'];

/**
 * Widgets each onboarding objective shows by default (J1). From the approved prototype, plus
 * the widgets added since: Debts for `debt`, Recurring for `bills`.
 */
export const objectiveWidgets: Record<Objective, readonly DashboardWidgetId[]> = {
  track: ['trend', 'recent', 'accounts'],
  budget: ['budgets', 'spending', 'pace'],
  save: ['goals'],
  bills: ['bills', 'recurring'],
  debt: ['debts', 'accounts'],
  ai: ['recent'],
};

/** The widgets shown by default for these objectives; every widget when there are none. */
export function defaultVisibleWidgets(objectives: readonly Objective[]): Set<DashboardWidgetId> {
  if (objectives.length === 0) return new Set(dashboardWidgetIds);
  const shown = new Set<DashboardWidgetId>(alwaysShownWidgets);
  for (const o of objectives) for (const w of objectiveWidgets[o]) shown.add(w);
  return shown;
}

export const dashboardLayoutItemSchema = z.object({
  id: dashboardWidgetIdSchema,
  visible: z.boolean(),
});
export type DashboardLayoutItem = z.infer<typeof dashboardLayoutItemSchema>;

/** Every widget once, in order; hidden ones stay listed so they keep their place. */
export const dashboardWidgetListSchema = z
  .array(dashboardLayoutItemSchema)
  .length(dashboardWidgetIds.length)
  .refine((ws) => new Set(ws.map((w) => w.id)).size === ws.length, {
    message: 'Each widget must appear once.',
  });

/** The signed-in member's layout for this workspace (FR-DASH-003); by default, every widget. */
export const dashboardLayoutSchema = z.object({
  widgets: dashboardWidgetListSchema,
  /** False while the default layout is in use. */
  customized: z.boolean(),
});
export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>;

export const updateDashboardLayoutSchema = z.object({ widgets: dashboardWidgetListSchema });
export type UpdateDashboardLayout = z.infer<typeof updateDashboardLayoutSchema>;

/** Rule thresholds (FR-DASH-006). Fixed rules over ledger figures, never a model. */
export const INSIGHT_BUDGET_NEAR_PERCENT = 80;
export const INSIGHT_SPENDING_CHANGE_PERCENT = 20;
export const INSIGHT_BILLS_DUE_DAYS = 3;
/** Pace and month-on-month rules wait for this many days of the month. */
export const INSIGHT_MIN_DAYS = 7;

export const insightToneSchema = z.enum(['warning', 'info', 'good']);
export type InsightTone = z.infer<typeof insightToneSchema>;

const tone = { tone: insightToneSchema };

export const insightSchema = z.discriminatedUnion('rule', [
  /** The overall budget isn't spent yet, but spending at this month's daily rate would pass it. */
  z.object({
    rule: z.literal('budget_pace'),
    ...tone,
    spent: moneyMinorSchema,
    limit: moneyMinorSchema,
    /** spent × days in month ÷ days so far, rounded down. */
    projected: moneyMinorSchema,
  }),
  /** Spent more than a budget: overall (`categoryId` null) or a category. */
  z.object({
    rule: z.literal('budget_over'),
    ...tone,
    categoryId: uuidSchema.nullable(),
    name: z.string().nullable(),
    spent: moneyMinorSchema,
    limit: moneyMinorSchema,
  }),
  /** A category budget at `INSIGHT_BUDGET_NEAR_PERCENT`% or more, not yet over. */
  z.object({
    rule: z.literal('budget_near'),
    ...tone,
    categoryId: uuidSchema,
    name: z.string(),
    percent: z.number().int().min(0),
  }),
  z.object({
    rule: z.literal('bills_overdue'),
    ...tone,
    count: z.number().int().min(1),
    amount: moneyMinorSchema,
  }),
  /** Open bills due from today to `INSIGHT_BILLS_DUE_DAYS` days ahead. */
  z.object({
    rule: z.literal('bills_due'),
    ...tone,
    count: z.number().int().min(1),
    amount: moneyMinorSchema,
  }),
  z.object({
    rule: z.literal('debts_overdue'),
    ...tone,
    direction: debtDirectionSchema,
    count: z.number().int().min(1),
    amount: moneyMinorSchema,
  }),
  /** Spending this month so far vs the same days of last month. */
  z.object({
    rule: z.literal('spending_change'),
    ...tone,
    direction: z.enum(['up', 'down']),
    /** |change| × 100 ÷ last month's figure, rounded down. */
    percent: z.number().int().min(0),
    current: moneyMinorSchema,
    previous: moneyMinorSchema,
    /** Days compared: the 1st to this day of each month. */
    day: z.number().int().min(1).max(31),
  }),
  /** An active goal with a target date that needs more each month than its recent pace. */
  z.object({
    rule: z.literal('goal_behind'),
    ...tone,
    goalId: uuidSchema,
    name: z.string(),
    neededPerMonth: moneyMinorSchema,
    monthlyPace: moneyMinorSchema.nullable(),
  }),
  /** An active goal whose target date passed before the target was reached. */
  z.object({
    rule: z.literal('goal_overdue'),
    ...tone,
    goalId: uuidSchema,
    name: z.string(),
    remaining: moneyMinorSchema,
  }),
]);
export type Insight = z.infer<typeof insightSchema>;

export const insightListSchema = z.object({
  /** Insights always describe the current month, as of today (Asia/Dhaka). */
  month: monthSchema,
  asOf: isoDateSchema,
  /** Warnings first, then information, then good news. */
  insights: z.array(insightSchema),
});
export type InsightList = z.infer<typeof insightListSchema>;
