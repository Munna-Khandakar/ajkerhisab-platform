import { z } from 'zod';

/** Lifecycle of a platform feature. The backend enforces it; hiding a menu item is not enough. */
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
