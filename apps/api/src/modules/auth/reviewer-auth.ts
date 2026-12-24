import { APIError } from 'better-auth/api';
import { REVIEWER_EMAIL, reviewerSignInSchema } from '@ajkerhisab/contracts';

/** Password lifecycle is operator-managed; public enrollment/reset/change stays closed. */
export const REVIEWER_DISABLED_PATHS = [
  '/sign-up/email',
  '/change-password',
  '/set-password',
  '/request-password-reset',
  '/reset-password',
  '/reset-password/:token',
];

export function validateReviewerSignIn(enabled: boolean, body: unknown) {
  if (!enabled) throw new APIError('NOT_FOUND', { message: 'Not found' });
  const input = reviewerSignInSchema.safeParse(body);
  if (!input.success) throw new APIError('BAD_REQUEST', { message: 'Invalid sign-in request' });
  if (input.data.email !== REVIEWER_EMAIL) {
    throw new APIError('UNAUTHORIZED', {
      code: 'INVALID_EMAIL_OR_PASSWORD',
      message: 'Invalid email or password',
    });
  }
  return input.data;
}
