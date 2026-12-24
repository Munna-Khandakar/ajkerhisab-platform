import { REVIEWER_EMAIL } from '@ajkerhisab/contracts';
import { validateReviewerSignIn } from './reviewer-auth.js';

describe('reviewer password boundary', () => {
  it('fails closed when disabled or targeting any other email', () => {
    expect(() => validateReviewerSignIn(false, { email: REVIEWER_EMAIL, password: 'x' })).toThrow();
    expect(() =>
      validateReviewerSignIn(true, { email: 'owner@example.test', password: 'x' }),
    ).toThrow();
  });
  it('normalizes the permitted identity, bounds credentials and rejects extra input', () => {
    expect(
      validateReviewerSignIn(true, { email: 'DEMO@AJKERHISAB.COM', password: 'x' }).email,
    ).toBe(REVIEWER_EMAIL);
    expect(() =>
      validateReviewerSignIn(true, { email: REVIEWER_EMAIL, password: 'x'.repeat(129) }),
    ).toThrow();
    expect(() =>
      validateReviewerSignIn(true, { email: REVIEWER_EMAIL, password: 'x', workspaceId: 'other' }),
    ).toThrow();
  });
});
