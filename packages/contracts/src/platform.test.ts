import { describe, expect, it } from 'vitest';
import {
  auditQuerySchema,
  completeOnboardingSchema,
  deleteAccountSchema,
  idempotencyKeySchema,
  accountTypeSchema,
  createAccountSchema,
  nonNegativeAmountSchema,
  completeOnboardingSchema as onboardingSchema,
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

  it('idempotency keys accept UUIDs and reject short or unsafe values', () => {
    expect(idempotencyKeySchema.safeParse('3f1c2b9e-8d4a-4f61-9a7e-2c5d8b1e0f42').success).toBe(
      true,
    );
    expect(idempotencyKeySchema.safeParse('short').success).toBe(false);
    expect(idempotencyKeySchema.safeParse('has spaces in it').success).toBe(false);
    expect(idempotencyKeySchema.safeParse('x'.repeat(129)).success).toBe(false);
  });

  it('amounts are non-negative integer minor units with an upper bound, never floats', () => {
    for (const ok of ['0', '125050', '1000000000000000']) {
      expect(nonNegativeAmountSchema.safeParse(ok).success).toBe(true);
    }
    for (const bad of ['-1', '12.50', '1e5', '', '01', '1000000000000001', ' 5']) {
      expect(nonNegativeAmountSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('accounts accept only user-facing types and default the opening balance to zero', () => {
    expect(createAccountSchema.parse({ name: ' Cash ', type: 'cash' })).toMatchObject({
      name: 'Cash',
      openingBalance: '0',
    });
    // Other liability is no longer created (Debt & lending instead); it stays a valid type.
    expect(createAccountSchema.safeParse({ name: 'x', type: 'other_liability' }).success).toBe(
      false,
    );
    expect(accountTypeSchema.safeParse('other_liability').success).toBe(true);
    expect(createAccountSchema.safeParse({ name: 'x', type: 'opening_equity' }).success).toBe(
      false,
    );
    expect(createAccountSchema.safeParse({ name: 'x', type: 'cash', balance: '1' }).success).toBe(
      false,
    );
  });

  it('onboarding accounts are optional, unique per type and limited to the six choices', () => {
    expect(onboardingSchema.parse(onboarding).accounts).toEqual([]);
    expect(
      onboardingSchema.safeParse({ ...onboarding, accounts: [{ type: 'cash' }, { type: 'cash' }] })
        .success,
    ).toBe(false);
    expect(
      onboardingSchema.safeParse({ ...onboarding, accounts: [{ type: 'savings' }] }).success,
    ).toBe(false);
  });
});
