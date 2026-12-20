import { z } from 'zod';
import { localeSchema } from './common.js';
import { displayNameSchema, themePreferenceSchema } from './users.js';
import { objectiveSchema, workspaceNameSchema } from './workspaces.js';

/**
 * Completes first-time onboarding: saves the profile and preferences and creates the user's
 * personal workspace. Idempotent — repeating it returns the existing workspace.
 * (Account creation with opening balances is added with the ledger in Phase 3.)
 */
export const completeOnboardingSchema = z.strictObject({
  name: displayNameSchema,
  locale: localeSchema,
  theme: themePreferenceSchema,
  workspaceName: workspaceNameSchema,
  objectives: z.array(objectiveSchema).min(1, 'Choose at least one goal').max(6),
});
export type CompleteOnboarding = z.infer<typeof completeOnboardingSchema>;
