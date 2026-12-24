import { z } from 'zod';
import { monthSchema } from './transactions.js';

/** The only account permitted to use the optional reviewer password flow. */
export const REVIEWER_EMAIL = 'demo@ajkerhisab.com';

/** Provisioning input is never returned, logged, or included in plugin packages. */
export const reviewerPasswordSchema = z.string().min(16).max(128);
export const reviewerSignInSchema = z.strictObject({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(128),
  callbackURL: z.string().min(1).max(8192).optional(),
  rememberMe: z.boolean().optional(),
});
export type ReviewerSignIn = z.infer<typeof reviewerSignInSchema>;
export const reviewerSeedMarkerSchema = z.object({ month: monthSchema, version: z.literal(1) });
