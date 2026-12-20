import { z } from 'zod';
import { onboardingAccountSchema } from './accounts.js';
import { localeSchema } from './common.js';
import { displayNameSchema, themePreferenceSchema } from './users.js';
import { objectiveSchema, workspaceNameSchema } from './workspaces.js';

/**
 * Completes first-time onboarding: saves the profile and preferences and creates the user's
 * personal workspace. Idempotent — repeating it returns the existing workspace.
 * Selected accounts are created with their opening balances in the same transaction.
 */
export const completeOnboardingSchema = z.strictObject({
  name: displayNameSchema,
  locale: localeSchema,
  theme: themePreferenceSchema,
  workspaceName: workspaceNameSchema,
  objectives: z.array(objectiveSchema).min(1, 'Choose at least one goal').max(6),
  accounts: z
    .array(onboardingAccountSchema)
    .max(6)
    .refine(
      (list) => new Set(list.map((a) => a.type)).size === list.length,
      'Each account type once',
    )
    .default([]),
});
export type CompleteOnboarding = z.input<typeof completeOnboardingSchema>;
export type CompleteOnboardingParsed = z.output<typeof completeOnboardingSchema>;
