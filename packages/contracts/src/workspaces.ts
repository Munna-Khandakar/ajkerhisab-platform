import { z } from 'zod';

export const workspaceTypeSchema = z.enum([
  'personal',
  'family',
  'business',
  'restaurant',
  'freelance',
  'property',
  'mess',
]);
export type WorkspaceType = z.infer<typeof workspaceTypeSchema>;

export const workspaceRoleSchema = z.enum(['owner', 'admin', 'member', 'viewer']);
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;

/** Goals chosen during onboarding; they decide the default dashboard widgets. */
export const objectiveSchema = z.enum(['track', 'budget', 'save', 'bills', 'debt', 'ai']);
export type Objective = z.infer<typeof objectiveSchema>;

export const dashboardWidgetSchema = z.enum([
  'trend',
  'spending',
  'recent',
  'budgets',
  'accounts',
  'bills',
  'goals',
  'pace',
  'payees',
]);
export type DashboardWidget = z.infer<typeof dashboardWidgetSchema>;

export const workspaceSettingsSchema = z.object({
  objectives: z.array(objectiveSchema).default([]),
  widgets: z.array(dashboardWidgetSchema).default([]),
  checklistDismissed: z.boolean().default(false),
});
export type WorkspaceSettings = z.infer<typeof workspaceSettingsSchema>;

export const workspaceNameSchema = z.string().trim().min(1, 'Enter a workspace name').max(60);

export const workspaceSummarySchema = z.object({
  id: z.uuid(),
  type: workspaceTypeSchema,
  name: z.string(),
  role: workspaceRoleSchema,
  baseCurrency: z.literal('BDT'),
  timeZone: z.string(),
});
export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;

export const workspaceDetailSchema = workspaceSummarySchema.extend({
  settings: workspaceSettingsSchema,
  permissions: z.array(z.string()),
  createdAt: z.iso.datetime(),
});
export type WorkspaceDetail = z.infer<typeof workspaceDetailSchema>;

export const updateWorkspaceSettingsSchema = z
  .strictObject({
    name: workspaceNameSchema.optional(),
    /** Deprecated (P4-07): ignored; the dashboard layout is per member. */
    widgets: z.array(dashboardWidgetSchema).max(9).optional(),
    checklistDismissed: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateWorkspaceSettings = z.infer<typeof updateWorkspaceSettingsSchema>;
