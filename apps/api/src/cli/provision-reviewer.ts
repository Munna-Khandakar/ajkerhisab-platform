import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { reviewerPasswordSchema } from '@ajkerhisab/contracts';
import { reviewerProvisionGuard } from './reviewer-guard.js';

if (process.env.NODE_ENV !== 'production' && existsSync('.env')) process.loadEnvFile('.env');
const refusal = reviewerProvisionGuard(
  process.env,
  process.argv.slice(2),
  existsSync('/.dockerenv'),
);
if (refusal) {
  console.error(refusal);
  process.exit(1);
}
const password = reviewerPasswordSchema.safeParse(process.env.REVIEWER_PASSWORD);
delete process.env.REVIEWER_PASSWORD;
if (!password.success) {
  console.error('Set REVIEWER_PASSWORD to a unique password of 16–128 characters.');
  process.exit(1);
}
const { createApp } = await import('../bootstrap.js');
const { provisionReviewer } = await import('../modules/auth/provision-reviewer.js');
const { app } = await createApp();
app.useLogger(['error', 'warn']);
try {
  await app.init();
  const result = await provisionReviewer(app, password.data, {
    rotatePassword: process.argv.includes('--rotate-password'),
  });
  console.warn(
    `Reviewer account ${result.status}; fixture month ${result.month}. Password not printed.`,
  );
} catch {
  console.error(
    'Reviewer provisioning failed. No credentials or financial data were printed. Check the provisioning instructions and account state.',
  );
  process.exitCode = 1;
} finally {
  await app.close();
}
