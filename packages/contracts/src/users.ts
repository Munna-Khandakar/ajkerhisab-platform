import { z } from 'zod';
import { localeSchema } from './common.js';

export const themePreferenceSchema = z.enum(['system', 'light', 'dark']);
export type ThemePreference = z.infer<typeof themePreferenceSchema>;

export const displayNameSchema = z.string().trim().min(1, 'Enter your name').max(80);

export const userProfileSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  emailVerified: z.boolean(),
  image: z.string().nullable(),
  locale: localeSchema,
  theme: themePreferenceSchema,
  onboarded: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const updateProfileSchema = z
  .strictObject({
    name: displayNameSchema.optional(),
    locale: localeSchema.optional(),
    theme: themePreferenceSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateProfile = z.infer<typeof updateProfileSchema>;

/** Account deletion must be confirmed by retyping the account email. */
export const deleteAccountSchema = z.strictObject({ confirmEmail: z.email() });
export type DeleteAccount = z.infer<typeof deleteAccountSchema>;

export const authProvidersSchema = z.object({
  google: z.boolean(),
  email: z.boolean(),
  reviewerPassword: z.boolean().default(false),
});
export type AuthProviders = z.infer<typeof authProvidersSchema>;

/** A sign-in session as shown in Settings → Security. Tokens are never exposed. */
export const sessionInfoSchema = z.object({
  id: z.uuid(),
  current: z.boolean(),
  createdAt: z.iso.datetime(),
  lastActiveAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  userAgent: z.string().nullable(),
});
export type SessionInfo = z.infer<typeof sessionInfoSchema>;

export const sessionListSchema = z.object({ sessions: z.array(sessionInfoSchema) });

/** Linked sign-in methods (e.g. Google, email link). */
export const signInMethodSchema = z.object({ provider: z.string(), linkedAt: z.iso.datetime() });
export type SignInMethod = z.infer<typeof signInMethodSchema>;
