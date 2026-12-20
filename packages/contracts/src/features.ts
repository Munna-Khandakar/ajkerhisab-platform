import { z } from 'zod';

/** Platform catalog state. The backend enforces it; hiding a menu item is not enough. */
export const featureStateSchema = z.enum(['coming_soon', 'available', 'enabled', 'disabled']);
export type FeatureState = z.infer<typeof featureStateSchema>;

export const featureKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,48}$/, 'Feature keys are lowercase kebab-case');

export const featureSchema = z.object({
  key: featureKeySchema,
  category: z.string(),
  state: featureStateSchema,
  sortOrder: z.number().int(),
});
export type Feature = z.infer<typeof featureSchema>;

/**
 * A feature as seen by one workspace.
 * - `enabled`: usable now (core features, or an `available` feature the workspace turned on)
 * - `available`: can be turned on by someone with `features.manage`
 * - `coming_soon`: visible but locked; users may register interest
 * - `disabled`: switched off platform-wide
 */
export const workspaceFeatureSchema = z.object({
  key: featureKeySchema,
  category: z.string(),
  status: featureStateSchema,
  /** True when the workspace may toggle it (catalog state `available`). */
  toggleable: z.boolean(),
  /** The signed-in user registered interest ("Notify me"). */
  interested: z.boolean(),
});
export type WorkspaceFeature = z.infer<typeof workspaceFeatureSchema>;

export const workspaceFeatureListSchema = z.object({ features: z.array(workspaceFeatureSchema) });

export const setFeatureEnabledSchema = z.strictObject({ enabled: z.boolean() });
export type SetFeatureEnabled = z.infer<typeof setFeatureEnabledSchema>;
