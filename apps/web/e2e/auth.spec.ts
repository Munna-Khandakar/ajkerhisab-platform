import { expect, test } from '@playwright/test';
import { signInWithEmail, uniqueEmail } from './support';

test('signed-out visitors are sent to sign-in', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { name: 'Welcome to AjkerHisab' })).toBeVisible();
  // Google is offered only when it is configured on the server.
  await expect(page.getByRole('button', { name: /google/i })).toHaveCount(0);
});

test('validates the email before sending a link', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email address').fill('not-an-email');
  await page.getByRole('button', { name: 'Continue with email' }).click();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
});

test('reviewer password opens the seeded workspace without email access', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Reviewer sign-in', exact: true }).click();
  await expect(page.getByLabel('Email address')).toHaveValue('demo@ajkerhisab.com');
  await expect(page.getByLabel('Email address')).toHaveAttribute('readonly', '');
  await page.getByLabel('Password', { exact: true }).fill('incorrect-reviewer-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(
    page.getByText('Sign-in failed. Check the reviewer password and try again.'),
  ).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_REVIEWER_PASSWORD!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/accounts');
  await expect(page.getByText('Plugin Review Cash', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Plugin Review Bank', { exact: true }).first()).toBeVisible();
});

test('reviewer form validates and remains usable in Bangla dark mode at narrow widths', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'বাংলা', exact: true }).click();
  await page.getByRole('button', { name: 'পর্যালোচকের সাইন ইন', exact: true }).click();
  await page.getByRole('button', { name: 'সাইন ইন করুন', exact: true }).click();
  await expect(page.getByText('পর্যালোচকের পাসওয়ার্ড লিখুন।')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('reviewer-sign-in-bn-dark.png'),
    fullPage: true,
  });
});

test('switches the sign-in page to Bangla', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'বাংলা' }).click();
  await expect(page.getByRole('heading', { name: 'আজকের হিসাব-এ স্বাগতম' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'bn');
});

test('rejects a used or invalid sign-in link', async ({ page }) => {
  const email = uniqueEmail('reuse');
  await signInWithEmail(page, email);
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.context().clearCookies();
  await page.goto(
    '/api/auth/magic-link/verify?token=not-a-real-token&callbackURL=%2Fdashboard&errorCallbackURL=%2Fsign-in',
  );
  await expect(page).toHaveURL(/\/sign-in\?error=/);
  await expect(page.getByText(/invalid or has expired/)).toBeVisible();
});

test('sends security headers and never caches API responses', async ({ request }) => {
  const page = await request.get('/sign-in');
  expect(page.headers()['x-frame-options']).toBe('DENY');
  expect(page.headers()['x-powered-by']).toBeUndefined();
  const api = await request.get('/api/v1/me');
  expect(api.status()).toBe(401);
  expect(api.headers()['cache-control']).toContain('no-store');
  expect((await request.get('/api/health/ready')).status()).toBe(404);
});
