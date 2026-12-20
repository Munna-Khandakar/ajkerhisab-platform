import { describe, expect, it } from 'vitest';
import {
  auditQuerySchema,
  completeOnboardingSchema,
  deleteAccountSchema,
  updateProfileSchema,
  updateWorkspaceSettingsSchema,
  workspaceSettingsSchema,
} from './index.js';

const onboarding = {
  name: ' Rahim ',
  locale: 'bn',
  theme: 'system',
  workspaceName: 'আমার হিসাব',
  objectives: ['track'],
};

describe('platform contracts', () => {
  it('accepts onboarding input and trims names', () => {
    expect(completeOnboardingSchema.parse(onboarding).name).toBe('Rahim');
  });

  it('rejects onboarding without goals, with unknown goals or extra fields', () => {
    expect(completeOnboardingSchema.safeParse({ ...onboarding, objectives: [] }).success).toBe(
      false,
    );
    expect(
      completeOnboardingSchema.safeParse({ ...onboarding, objectives: ['gamble'] }).success,
    ).toBe(false);
    expect(completeOnboardingSchema.safeParse({ ...onboarding, role: 'owner' }).success).toBe(
      false,
    );
  });

  it('profile updates are strict and non-empty', () => {
    expect(updateProfileSchema.safeParse({ theme: 'dark' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
    expect(updateProfileSchema.safeParse({ email: 'x@example.test' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('workspace settings default safely and updates cannot set objectives', () => {
    expect(workspaceSettingsSchema.parse({})).toEqual({
      objectives: [],
      widgets: [],
      checklistDismissed: false,
    });
    expect(updateWorkspaceSettingsSchema.safeParse({ objectives: ['save'] }).success).toBe(false);
  });

  it('account deletion requires an email confirmation', () => {
    expect(deleteAccountSchema.safeParse({}).success).toBe(false);
    expect(deleteAccountSchema.safeParse({ confirmEmail: 'a@example.test' }).success).toBe(true);
  });

  it('caps audit page size', () => {
    expect(auditQuerySchema.parse({}).limit).toBe(30);
    expect(auditQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
  });
});
