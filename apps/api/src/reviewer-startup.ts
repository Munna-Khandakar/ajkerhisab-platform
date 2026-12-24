import { Logger, type INestApplicationContext } from '@nestjs/common';
import { reviewerPasswordSchema } from '@ajkerhisab/contracts';
import { reviewerRuntimeGuard } from './cli/reviewer-guard.js';
import { provisionReviewer } from './modules/auth/provision-reviewer.js';

export async function provisionAtStartup(
  app: INestApplicationContext,
  env: Record<string, string | undefined>,
  inContainer: boolean,
) {
  const secret = env.REVIEWER_PASSWORD;
  delete env.REVIEWER_PASSWORD;
  if (env.REVIEWER_LOGIN_ENABLED !== 'true' || secret === undefined) return;
  const refusal = reviewerRuntimeGuard(env, inContainer);
  const password = reviewerPasswordSchema.safeParse(secret);
  if (refusal || !password.success) {
    Logger.error(refusal ?? 'REVIEWER_PASSWORD must have 16–128 characters.', 'ReviewerStartup');
    return;
  }
  try {
    const result = await provisionReviewer(app, password.data, { rotatePassword: 'if-different' });
    Logger.log(
      `Reviewer account ${result.status}, fixture month ${result.month}.`,
      'ReviewerStartup',
    );
    return result;
  } catch {
    // Do not expose database errors or block normal users over an optional demo account.
    Logger.error(
      'Reviewer setup failed. Check the reviewer account, provisioning marker and database.',
      'ReviewerStartup',
    );
    return;
  }
}
